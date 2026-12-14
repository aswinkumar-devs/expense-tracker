package com.expensetracker.mobile;

import android.content.SharedPreferences;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        SharedPreferences prefs = getSharedPreferences(MobileLockPlugin.PREFS, MODE_PRIVATE);
        boolean lockEnabled = prefs.getBoolean(MobileLockPlugin.KEY_LOCK_ENABLED, false);
        MobileLockPlugin.initLaunchState(lockEnabled);
        registerPlugin(MobileLockPlugin.class);
        super.onCreate(savedInstanceState);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            MobileLockPlugin.triggerLaunchLockIfNeeded(this);
        }
    }
}
