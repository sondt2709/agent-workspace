package com.agentworkspace.android.spike

import android.os.Bundle
import com.getcapacitor.BridgeActivity

/** The one Activity: the Capacitor WebView with the AW plugins (openspec spike-capacitor-mobile). */
class MainActivity : BridgeActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        registerPlugin(AwEnginePlugin::class.java)
        registerPlugin(AwKeystorePlugin::class.java)
        registerPlugin(AwServicePlugin::class.java)
        registerPlugin(AwQrPlugin::class.java)
        registerPlugin(AwFilesPlugin::class.java)
        super.onCreate(savedInstanceState)
    }
}
