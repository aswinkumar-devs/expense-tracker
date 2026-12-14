package com.expensetracker.mobile;

import android.content.SharedPreferences;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    private View nativePrivacyScrim;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        SharedPreferences prefs = getSharedPreferences(MobileLockPlugin.PREFS, MODE_PRIVATE);
        boolean lockEnabled = prefs.getBoolean(MobileLockPlugin.KEY_LOCK_ENABLED, false);
        MobileLockPlugin.initLaunchState(lockEnabled);
        registerPlugin(MobileLockPlugin.class);
        super.onCreate(savedInstanceState);

        if (lockEnabled) {
            attachPrivacyScrim();
        }
    }

    private void attachPrivacyScrim() {
        ViewGroup content = findViewById(android.R.id.content);
        if (content == null) return;
        View scrim = new View(this);
        scrim.setBackgroundColor(0xFF050A18);
        scrim.setClickable(true);
        scrim.setFocusable(true);
        scrim.setLayoutParams(
            new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        );
        content.addView(scrim);
        nativePrivacyScrim = scrim;
        MobileLockPlugin.attachScrimView(scrim);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            MobileLockPlugin.triggerLaunchLockIfNeeded(this);
        }
    }

    @Override
    protected void onDestroy() {
        MobileLockPlugin.detachScrimView(nativePrivacyScrim);
        nativePrivacyScrim = null;
        super.onDestroy();
    }
}
