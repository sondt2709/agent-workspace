package com.agentworkspace.engine

import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray

/** The value of a Relay or Discovery choice: no server, the Syncthing servers, or an own server. */
enum class NetworkChoice(
    /** The value in the choice file and in a routes file (`none`, `syncthing`, `own`). */
    val wire: String,
) {
    NONE("none"),
    SYNCTHING("syncthing"),
    OWN("own"),
    ;

    companion object {
        /** The choice of a wire value, or null for another value. */
        fun of(wire: String?): NetworkChoice? = entries.firstOrNull { it.wire == wire }
    }
}

/**
 * The Relay and Discovery choices of the phone for one workspace (openspec sync-relay-discovery).
 * Relay `own` on the phone has no address and no token: the phone dials the routes of its peers.
 */
data class WorkspaceNetwork(
    val relay: NetworkChoice = NetworkChoice.NONE,
    val discovery: NetworkChoice = NetworkChoice.NONE,
    /** Discovery `own`: `https://host:port/` with an optional `?id=<server id>`. */
    val discoveryAddress: String? = null,
)

/** A relay route of a peer from its signed routes file: kind `syncthing` or `own`. */
data class RelayRoute(
    val kind: NetworkChoice,
    /** `relay://host:port/?id=<relay id>`, with no token. */
    val address: String,
)

/**
 * The engine options and the peer addresses of the choices: a port of `networkOptions` and
 * `peerAddresses` of plugins/sync-syncthing/src/network.ts. One engine serves all workspaces, so the
 * options are the union of the choices. The phone never listens on a relay: it only dials.
 */
object Network {
    /** The global discovery servers of the Syncthing project in the engine options. */
    const val SYNCTHING_DISCOVERY = "default"

    /** The value that makes the engine find a device by local and global discovery. */
    const val DYNAMIC = "dynamic"

    /** The engine options of the choices (with no reconnect interval): `PATCH /rest/config/options`. */
    fun options(
        listen: String,
        networks: List<WorkspaceNetwork>,
    ): JsonObject {
        val servers = mutableListOf<String>()
        for (n in networks) {
            if (n.discovery == NetworkChoice.SYNCTHING) servers += SYNCTHING_DISCOVERY
            if (n.discovery == NetworkChoice.OWN && !n.discoveryAddress.isNullOrEmpty()) servers += n.discoveryAddress
        }
        val global = servers.isNotEmpty()
        return buildJsonObject {
            put("localAnnounceEnabled", true)
            put("globalAnnounceEnabled", global)
            putJsonArray("globalAnnounceServers") { servers.distinct().forEach { add(JsonPrimitive(it)) } }
            put("relaysEnabled", networks.any { it.relay != NetworkChoice.NONE })
            put("announceLANAddresses", global)
            put("natEnabled", false)
            putJsonArray("listenAddresses") { add(JsonPrimitive(listen)) }
        }
    }

    /**
     * The addresses to dial a peer: the record addresses, `dynamic`, then each route whose kind a Relay
     * choice of a shared workspace allows. No duplicates, and the order stays.
     */
    fun peerAddresses(
        record: List<String>,
        routes: List<RelayRoute>,
        networks: List<WorkspaceNetwork>,
    ): List<String> {
        val allowed = networks.map { it.relay }.toSet() - NetworkChoice.NONE
        val relays = routes.filter { it.kind in allowed }.map { it.address }
        return (record + DYNAMIC + relays).distinct()
    }
}
