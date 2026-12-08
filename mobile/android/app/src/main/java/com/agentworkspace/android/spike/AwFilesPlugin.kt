package com.agentworkspace.android.spike

import android.content.ActivityNotFoundException
import android.content.Intent
import android.webkit.MimeTypeMap
import androidx.core.content.FileProvider
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.io.File

/**
 * Opens a file of the workspace folder in another app (an artifact, a document). Only a path in
 * the workspaces folder of the Node host is allowed.
 */
@CapacitorPlugin(name = "AwFiles")
class AwFilesPlugin : Plugin() {
    @PluginMethod
    fun open(call: PluginCall) {
        val root = File(context.filesDir, "nodejs/data/workspaces").canonicalFile
        val file = File(root, call.getString("path") ?: return call.reject("path is missing")).canonicalFile
        if (!file.path.startsWith(root.path + File.separator) || !file.isFile) return call.reject("not a workspace file")
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
        val type = MimeTypeMap.getSingleton().getMimeTypeFromExtension(file.extension) ?: "application/octet-stream"
        val intent = Intent(Intent.ACTION_VIEW).setDataAndType(uri, type).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        try {
            activity.startActivity(intent)
            call.resolve(JSObject().put("opened", true))
        } catch (_: ActivityNotFoundException) {
            call.resolve(JSObject().put("opened", false))
        }
    }
}
