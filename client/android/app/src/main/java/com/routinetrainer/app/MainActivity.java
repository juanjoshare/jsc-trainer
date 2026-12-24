package com.routinetrainer.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(WorkoutServicePlugin.class);
        registerPlugin(EmbeddedWebViewPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
