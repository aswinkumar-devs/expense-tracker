package com.expensetracker.mobile;

import android.app.KeyguardManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.View;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.lang.ref.WeakReference;
import java.util.concurrent.Executor;

@CapacitorPlugin(name = "MobileLock")
public class MobileLockPlugin extends Plugin {

    public static final String PREFS = "bet_mobile_lock_prefs";
    public static final String KEY_LOCK_ENABLED = "lock_enabled";

    private static volatile boolean launchLockRequired = false;
    private static volatile boolean launchUnlocked = false;
    private static volatile boolean promptShowing = false;
    private static volatile boolean launchPromptTriggered = false;
    private static volatile int autoRetryCount = 0;
    private static volatile long launchTriggerElapsedMs = 0L;
    private static volatile long lastSuccessElapsedMs = 0L;
    private static volatile MobileLockPlugin activeInstance = null;
    private static volatile WeakReference<View> scrimRef = new WeakReference<>(null);

    public static void initLaunchState(boolean enabled) {
        launchLockRequired = enabled;
        launchUnlocked = !enabled;
        promptShowing = false;
        launchPromptTriggered = false;
        autoRetryCount = 0;
        launchTriggerElapsedMs = 0L;
        lastSuccessElapsedMs = 0L;
    }

    public static void attachScrimView(@Nullable View view) {
        scrimRef = new WeakReference<>(view);
        if (view != null && (!launchLockRequired || launchUnlocked)) {
            view.setVisibility(View.GONE);
        }
    }

    public static void detachScrimView(@Nullable View view) {
        View cur = scrimRef.get();
        if (cur == null || cur == view) {
            scrimRef = new WeakReference<>(null);
        }
    }

    private static void setScrimVisible(FragmentActivity activity, boolean visible) {
        activity.runOnUiThread(() -> {
            View scrim = scrimRef.get();
            if (scrim != null) {
                scrim.setVisibility(visible ? View.VISIBLE : View.GONE);
            }
        });
    }

    public static void triggerLaunchLockIfNeeded(FragmentActivity activity) {
        if (!launchLockRequired || launchUnlocked || launchPromptTriggered || promptShowing) {
            return;
        }
        launchPromptTriggered = true;
        autoRetryCount = 0;
        launchTriggerElapsedMs = SystemClock.elapsedRealtime();
        showPromptInternal(
            activity,
            "Unlock Expense Tracker",
            "Verify with your phone lock",
            null,
            null,
            true
        );
    }

    @Override
    public void load() {
        super.load();
        activeInstance = this;
    }

    @Override
    protected void handleOnDestroy() {
        if (activeInstance == this) {
            activeInstance = null;
        }
        super.handleOnDestroy();
    }

    private static void emitLockState(boolean unlocked, boolean cancelled, String error) {
        MobileLockPlugin inst = activeInstance;
        if (inst == null) return;
        JSObject data = new JSObject();
        data.put("unlocked", unlocked);
        data.put("cancelled", cancelled);
        data.put("promptActive", promptShowing);
        if (error != null) data.put("error", error);
        inst.notifyListeners("lockStateChanged", data, true);
    }

    private static int resolveAuthenticators(Context ctx) {
        BiometricManager bm = BiometricManager.from(ctx);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            // Prefer hardware fingerprint / strong biometric + PIN directly to avoid camera face-service warm-up delay
            if (bm.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG) == BiometricManager.BIOMETRIC_SUCCESS) {
                return BiometricManager.Authenticators.BIOMETRIC_STRONG | BiometricManager.Authenticators.DEVICE_CREDENTIAL;
            }
            if (bm.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_WEAK) == BiometricManager.BIOMETRIC_SUCCESS) {
                return BiometricManager.Authenticators.BIOMETRIC_WEAK | BiometricManager.Authenticators.DEVICE_CREDENTIAL;
            }
            return BiometricManager.Authenticators.DEVICE_CREDENTIAL;
        }
        return 0;
    }

    @PluginMethod
    public void setLockConfig(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        SharedPreferences prefs = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        prefs.edit().putBoolean(KEY_LOCK_ENABLED, enabled).apply();
        if (!enabled) {
            launchLockRequired = false;
            launchUnlocked = true;
            FragmentActivity act = getActivity();
            if (act != null) setScrimVisible(act, false);
        }
        call.resolve();
    }

    @PluginMethod
    public void getLaunchLockState(PluginCall call) {
        SharedPreferences prefs = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        boolean enabled = prefs.getBoolean(KEY_LOCK_ENABLED, false);
        long now = SystemClock.elapsedRealtime();
        boolean recentlyUnlocked = lastSuccessElapsedMs > 0 && (now - lastSuccessElapsedMs) < 5000;
        JSObject ret = new JSObject();
        ret.put("lockEnabled", enabled);
        ret.put("unlocked", !enabled || launchUnlocked || recentlyUnlocked);
        ret.put("promptActive", promptShowing);
        ret.put("launchFlow", enabled && launchLockRequired && !launchUnlocked);
        ret.put("recentlyUnlocked", recentlyUnlocked);
        call.resolve(ret);
    }

    @PluginMethod
    public void isAvailable(PluginCall call) {
        Context ctx = getContext();
        BiometricManager bm = BiometricManager.from(ctx);
        KeyguardManager km = (KeyguardManager) ctx.getSystemService(Context.KEYGUARD_SERVICE);
        boolean hasDeviceLock = km != null && km.isDeviceSecure();

        int bioRes = bm.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_WEAK);
        boolean hasBiometric = bioRes == BiometricManager.BIOMETRIC_SUCCESS;

        boolean available;
        String mode;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            int combined = bm.canAuthenticate(
                BiometricManager.Authenticators.BIOMETRIC_STRONG
                    | BiometricManager.Authenticators.BIOMETRIC_WEAK
                    | BiometricManager.Authenticators.DEVICE_CREDENTIAL
            );
            available = combined == BiometricManager.BIOMETRIC_SUCCESS;
            mode = hasBiometric ? "biometric_and_device" : (hasDeviceLock ? "device_credential" : "none");
        } else {
            available = hasBiometric || hasDeviceLock;
            mode = hasBiometric ? "biometric_and_device" : (hasDeviceLock ? "device_credential" : "none");
        }

        JSObject ret = new JSObject();
        ret.put("available", available);
        ret.put("hasBiometric", hasBiometric);
        ret.put("hasDeviceLock", hasDeviceLock);
        ret.put("mode", mode);
        call.resolve(ret);
    }

    @PluginMethod
    public void authenticate(PluginCall call) {
        FragmentActivity activity = getActivity();
        if (activity == null) {
            call.reject("Activity unavailable", "UNAVAILABLE");
            return;
        }

        if (promptShowing) {
            call.reject("Authentication already in progress", "IN_PROGRESS");
            return;
        }

        String title = call.getString("title", "Unlock Expense Tracker");
        String subtitle = call.getString("subtitle", "Verify with your phone lock");
        String description = call.getString("description", "");

        showPromptInternal(activity, title, subtitle, description, call, false);
    }

    private static void showPromptInternal(
        FragmentActivity activity,
        String title,
        String subtitle,
        @Nullable String description,
        @Nullable PluginCall call,
        boolean isLaunchFlow
    ) {
        promptShowing = true;
        activity.runOnUiThread(() -> {
            Executor executor = ContextCompat.getMainExecutor(activity);
            BiometricPrompt prompt = new BiometricPrompt(
                activity,
                executor,
                new BiometricPrompt.AuthenticationCallback() {
                    @Override
                    public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) {
                        super.onAuthenticationSucceeded(result);
                        promptShowing = false;
                        launchUnlocked = true;
                        launchLockRequired = false;
                        lastSuccessElapsedMs = SystemClock.elapsedRealtime();
                        setScrimVisible(activity, false);
                        emitLockState(true, false, null);
                        if (call != null) {
                            JSObject ret = new JSObject();
                            ret.put("unlocked", true);
                            call.resolve(ret);
                        }
                    }

                    @Override
                    public void onAuthenticationError(int errorCode, @NonNull CharSequence errString) {
                        super.onAuthenticationError(errorCode, errString);
                        promptShowing = false;

                        long sinceLaunch = SystemClock.elapsedRealtime() - launchTriggerElapsedMs;
                        boolean focusTransientCancel =
                            isLaunchFlow
                                && autoRetryCount < 2
                                && (errorCode == BiometricPrompt.ERROR_CANCELED || errorCode == BiometricPrompt.ERROR_HW_UNAVAILABLE)
                                && sinceLaunch < 1500;

                        if (focusTransientCancel && !activity.isFinishing() && !activity.isDestroyed()) {
                            autoRetryCount++;
                            new Handler(Looper.getMainLooper()).postDelayed(() -> {
                                if (!activity.isFinishing() && !activity.isDestroyed() && !launchUnlocked && !promptShowing) {
                                    showPromptInternal(activity, title, subtitle, description, call, true);
                                }
                            }, 220);
                            return;
                        }

                        // Remove native scrim when cancelled so JS fallback button screen can handle manual retry cleanly
                        setScrimVisible(activity, false);

                        boolean cancelled =
                            errorCode == BiometricPrompt.ERROR_USER_CANCELED
                                || errorCode == BiometricPrompt.ERROR_NEGATIVE_BUTTON
                                || errorCode == BiometricPrompt.ERROR_CANCELED;
                        emitLockState(false, cancelled, errString.toString());
                        if (call != null) {
                            call.reject(errString.toString(), cancelled ? "CANCELLED" : "ERROR_" + errorCode);
                        }
                    }

                    @Override
                    public void onAuthenticationFailed() {
                        super.onAuthenticationFailed();
                    }
                }
            );

            BiometricPrompt.PromptInfo.Builder builder = new BiometricPrompt.PromptInfo.Builder()
                .setTitle(title)
                .setSubtitle(subtitle)
                .setConfirmationRequired(false);

            if (description != null && !description.isEmpty()) {
                builder.setDescription(description);
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                builder.setAllowedAuthenticators(resolveAuthenticators(activity));
            } else {
                builder.setDeviceCredentialAllowed(true);
            }

            try {
                prompt.authenticate(builder.build());
            } catch (Exception ex) {
                promptShowing = false;
                setScrimVisible(activity, false);
                String msg = ex.getMessage() != null ? ex.getMessage() : "Authentication failed";
                emitLockState(false, false, msg);
                if (call != null) {
                    call.reject(msg, "ERROR_INIT");
                }
            }
        });
    }
}
