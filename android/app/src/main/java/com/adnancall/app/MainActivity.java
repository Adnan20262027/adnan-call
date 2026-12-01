package com.adnancall.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AdnanCallPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
