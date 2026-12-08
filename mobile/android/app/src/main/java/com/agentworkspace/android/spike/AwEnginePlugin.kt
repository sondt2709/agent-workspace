package com.agentworkspace.android.spike

import com.agentworkspace.engine.EnginePaths
import com.agentworkspace.engine.EnginePlatform
import com.agentworkspace.engine.EngineSettings
import com.agentworkspace.engine.LocalSocketConnector
import com.agentworkspace.engine.ProcessEngineLauncher
import com.agentworkspace.engine.StaleEngines
import com.agentworkspace.engine.SyncEngineController
import com.agentworkspace.shared.index.openWorkspaceIndex
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import java.io.File

/**
 * The sync engine of the phone through `SyncEngineController` of android/engine (a Gradle
 * dependency, not a copy). The spike calls only the status: it never syncs with a real device.
 */
@CapacitorPlugin(name = "AwEngine")
class AwEnginePlugin : Plugin() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    private val binary by lazy { File(context.applicationInfo.nativeLibraryDir, StaleEngines.BINARY_NAME) }

    private val controller by lazy {
        SyncEngineController(
            platform =
                EnginePlatform(
                    paths = EnginePaths(context.filesDir.toPath()),
                    launcher = ProcessEngineLauncher(binary.toPath()),
                    connector = LocalSocketConnector,
                    openIndex = { openWorkspaceIndex(context, it) },
                    kill = { pid -> android.os.Process.killProcess(pid.toInt()) },
                ),
            scope = scope,
            engineSettings = { EngineSettings(name = "pixel-9") },
        )
    }

    @PluginMethod
    fun status(call: PluginCall) {
        scope.launch {
            runCatching {
                val peers = controller.status()
                JSObject()
                    .put("state", controller.state.value.wire)
                    .put("workspaces", JSArray(controller.workspaces()))
                    .put("peers", peers.size)
                    .put("binary", binary.path)
                    .put("binaryInstalled", binary.canExecute())
                    .put("binaryBytes", binary.length())
            }.onSuccess(call::resolve).onFailure { call.reject(it.message ?: it.toString()) }
        }
    }
}
