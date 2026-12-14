package com.expensetracker.mobile;

import android.app.KeyguardManager;
import android.content.Context;
import android.os.Build;
import androidx.annotation.NonNull;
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

    private static final int AUTH_ALL_ANDROID_R =
        BiometricManager.Authenticators.BIOMETRIC_STRONG
            | BiometricManager.Authenticators.BIOMETRIC_WEAK
            | BiometricManager.Authenticators.DEVICE_CREDENTIAL;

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

        String title = call.getString("title", "Unlock Expense Tracker");
        String subtitle = call.getString("subtitle", "Use your mobile fingerprint, face, or screen lock");
        String description = call.getString("description", "");

        activity.runOnUiThread(() -> {
            Executor executor = ContextCompat.getMainExecutor(activity);
            BiometricPrompt prompt = new BiometricPrompt(
                activity,
                executor,
                new BiometricPrompt.AuthenticationCallback() {
                    @Override
                    public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) {
                        super.onAuthenticationSucceeded(result);
                        JSObject ret = new JSObject();
                        ret.put("unlocked", true);
                        call.resolve(ret);
                    }

                    @Override
                    public void onAuthenticationError(int errorCode, @NonNull CharSequence errString) {
                        super.onAuthenticationError(errorCode, errString);
                        boolean cancelled =
                            errorCode == BiometricPrompt.ERROR_USER_CANCELED
                                || errorCode == BiometricPrompt.ERROR_NEGATIVE_BUTTON
                                || errorCode == BiometricPrompt.ERROR_CANCELED;
                        call.reject(errString.toString(), cancelled ? "CANCELLED" : "ERROR_" + errorCode);
                    }

                    @Override
                    public void onAuthenticationFailed() {
                        super.onAuthenticationFailed();
                        // Keep prompt open so user can retry fingerprint/PIN without rejecting early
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
                call.reject(ex.getMessage() != null ? ex.getMessage() : "Authentication failed", "ERROR_INIT");
            }
        });
    }
}
