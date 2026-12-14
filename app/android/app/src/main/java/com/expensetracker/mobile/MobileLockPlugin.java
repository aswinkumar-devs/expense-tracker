package com.expensetracker.mobile;

import android.app.KeyguardManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.view.ViewTreeObserver;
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
import java.util.concurrent.Executor;

@CapacitorPlugin(name = "MobileLock")
public class MobileLockPlugin extends Plugin {

    public static final String PREFS = "bet_mobile_lock_prefs";
    public static final String KEY_LOCK_ENABLED = "lock_enabled";

    private static volatile boolean launchLockRequired = false;
    private static volatile boolean launchUnlocked = false;
    private static volatile boolean promptShowing = false;
    private static volatile boolean launchPromptTriggered = false;
    private static volatile MobileLockPlugin activeInstance = null;

    private static final int AUTH_ALL_ANDROID_R =
        BiometricManager.Authenticators.BIOMETRIC_STRONG
            | BiometricManager.Authenticators.BIOMETRIC_WEAK
            | BiometricManager.Authenticators.DEVICE_CREDENTIAL;

    public static void initLaunchState(boolean enabled) {
        launchLockRequired = enabled;
        launchUnlocked = !enabled;
        promptShowing = false;
        launchPromptTriggered = false;
    }

    public static void triggerLaunchLockIfNeeded(FragmentActivity activity) {
        if (!launchLockRequired || launchUnlocked || launchPromptTriggered || promptShowing) {
            return;
        }
        launchPromptTriggered = true;
        showPromptInternal(
            activity,
            "Unlock Expense Tracker",
            "Use your fingerprint, face, or mobile screen lock",
            "Verify identity to access your finances",
            null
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

    @PluginMethod
    public void setLockConfig(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        SharedPreferences prefs = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        prefs.edit().putBoolean(KEY_LOCK_ENABLED, enabled).apply();
        if (!enabled) {
            launchLockRequired = false;
            launchUnlocked = true;
        }
        call.resolve();
    }

    @PluginMethod
    public void getLaunchLockState(PluginCall call) {
        SharedPreferences prefs = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        boolean enabled = prefs.getBoolean(KEY_LOCK_ENABLED, false);
        JSObject ret = new JSObject();
        ret.put("lockEnabled", enabled);
        ret.put("unlocked", !enabled || launchUnlocked);
        ret.put("promptActive", promptShowing);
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
            int combined = bm.canAuthenticate(AUTH_ALL_ANDROID_R);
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
        String subtitle = call.getString("subtitle", "Use your mobile fingerprint, face, or screen lock");
        String description = call.getString("description", "");

        showPromptInternal(activity, title, subtitle, description, call);
    }

    private static void runWhenFocused(FragmentActivity activity, Runnable action) {
        activity.runOnUiThread(() -> {
            View decor = activity.getWindow() != null ? activity.getWindow().getDecorView() : null;
            if (decor == null || activity.hasWindowFocus()) {
                action.run();
                return;
            }
            Handler handler = new Handler(Looper.getMainLooper());
            final boolean[] ran = { false };
            Runnable once = () -> {
                if (!ran[0]) {
                    ran[0] = true;
                    action.run();
                }
            };
            ViewTreeObserver vto = decor.getViewTreeObserver();
            if (vto.isAlive()) {
                vto.addOnWindowFocusChangeListener(
                    new ViewTreeObserver.OnWindowFocusChangeListener() {
                        @Override
                        public void onWindowFocusChanged(boolean hasFocus) {
                            if (hasFocus) {
                                if (decor.getViewTreeObserver().isAlive()) {
                                    decor.getViewTreeObserver().removeOnWindowFocusChangeListener(this);
                                }
                                once.run();
                            }
                        }
                    }
                );
            }
            handler.postDelayed(once, 350);
        });
    }

    private static void showPromptInternal(
        FragmentActivity activity,
        String title,
        String subtitle,
        String description,
        @Nullable PluginCall call
    ) {
        promptShowing = true;
        runWhenFocused(activity, () -> {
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
                .setSubtitle(subtitle);

            if (description != null && !description.isEmpty()) {
                builder.setDescription(description);
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                builder.setAllowedAuthenticators(AUTH_ALL_ANDROID_R);
            } else {
                builder.setDeviceCredentialAllowed(true);
            }

            try {
                prompt.authenticate(builder.build());
            } catch (Exception ex) {
                promptShowing = false;
                String msg = ex.getMessage() != null ? ex.getMessage() : "Authentication failed";
                emitLockState(false, false, msg);
                if (call != null) {
                    call.reject(msg, "ERROR_INIT");
                }
            }
        });
    }
}
