package com.agentworkspace.android.spike

import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.codescanner.GmsBarcodeScannerOptions
import com.google.mlkit.vision.codescanner.GmsBarcodeScanning

/** Scans the pairing QR code with the Google code scanner (the library of the AW app). */
@CapacitorPlugin(name = "AwQr")
class AwQrPlugin : Plugin() {
    @PluginMethod
    fun scan(call: PluginCall) {
        val options = GmsBarcodeScannerOptions.Builder().setBarcodeFormats(Barcode.FORMAT_QR_CODE).build()
        GmsBarcodeScanning
            .getClient(activity, options)
            .startScan()
            .addOnSuccessListener { call.resolve(JSObject().put("text", it.rawValue)) }
            .addOnCanceledListener { call.resolve(JSObject().put("text", null as String?)) }
            .addOnFailureListener { call.reject(it.message ?: it.toString()) }
    }
}
