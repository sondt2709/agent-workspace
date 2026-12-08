package com.agentworkspace.android.spike

import android.content.Intent
import androidx.core.content.ContextCompat
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/** Starts and stops the foreground service that keeps the app process (and Node) alive. */
@CapacitorPlugin(name = "AwService")
class AwServicePlugin : Plugin() {
    @PluginMethod
    fun start(call: PluginCall) {
        ContextCompat.startForegroundService(context, Intent(context, AwNodeService::class.java))
        call.resolve(JSObject().put("running", true))
    }

    @PluginMethod
    fun stop(call: PluginCall) {
        context.stopService(Intent(context, AwNodeService::class.java))
        call.resolve(JSObject().put("running", false))
    }
}
