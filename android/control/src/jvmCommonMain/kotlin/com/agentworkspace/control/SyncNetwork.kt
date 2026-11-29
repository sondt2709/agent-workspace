package com.agentworkspace.control

import com.agentworkspace.engine.NetworkChoice
import com.agentworkspace.engine.RelayRoute
import com.agentworkspace.engine.WorkspaceNetwork
import com.agentworkspace.identity.Encoding
import com.agentworkspace.identity.Records
import com.agentworkspace.schema.DeviceRoutesV1
import com.agentworkspace.shared.files.WorkspaceFiles
import com.agentworkspace.shared.model.AwJson
import com.agentworkspace.shared.model.DocumentException
import com.agentworkspace.shared.model.DocumentReader
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardCopyOption
import java.util.concurrent.ConcurrentHashMap

/**
 * The Relay and Discovery choices of the phone, one file per workspace (openspec sync-relay-discovery):
 * `<files>/sync-network/<workspace id>.json`. The choices stay on the phone: they never sync. A
 * missing file or a file with bad content gives no relay and no discovery server.
 */
class NetworkChoiceStore(
    private val dir: Path,
) {
    private fun file(workspace: String): Path {
        require(WORKSPACE.matches(workspace)) { "The workspace id $workspace is not valid" }
        return dir.resolve("$workspace.json")
    }

    fun read(workspace: String): WorkspaceNetwork {
        val file = file(workspace)
        if (!Files.isRegularFile(file)) return WorkspaceNetwork()
        val o =
            runCatching { Json.parseToJsonElement(Files.readAllBytes(file).decodeToString()) as? JsonObject }
                .getOrNull() ?: return WorkspaceNetwork()
        val relay = NetworkChoice.of(o.text("relay")) ?: return WorkspaceNetwork()
        val discovery = NetworkChoice.of(o.text("discovery")) ?: return WorkspaceNetwork()
        val address = o.text("discovery_address")
        return when {
            discovery != NetworkChoice.OWN -> WorkspaceNetwork(relay, discovery)
            address != null && NetworkTexts.isDiscoveryAddress(address) -> WorkspaceNetwork(relay, discovery, address)
            else -> WorkspaceNetwork()
        }
    }

    /** The choices of each workspace, in the order of [workspaces]. */
    fun all(workspaces: List<String>): List<WorkspaceNetwork> = workspaces.map(::read)

    fun write(
        workspace: String,
        network: WorkspaceNetwork,
    ) {
        val own = network.discovery == NetworkChoice.OWN
        require(!own || network.discoveryAddress?.let(NetworkTexts::isDiscoveryAddress) == true) {
            "Discovery own needs an address of the form https://<host>:<port>/"
        }
        val text =
            buildJsonObject {
                put("relay", network.relay.wire)
                put("discovery", network.discovery.wire)
                put("discovery_address", if (own) JsonPrimitive(network.discoveryAddress) else JsonNull)
            }.toString() + "\n"
        val file = file(workspace)
        Files.createDirectories(file.parent)
        val temp = file.resolveSibling("${file.fileName}.aw-new")
        Files.write(temp, text.encodeToByteArray())
        Files.move(temp, file, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE)
    }

    private companion object {
        val WORKSPACE = Regex("^[A-Za-z0-9][A-Za-z0-9_-]*$")

        fun JsonObject.text(key: String): String? = (this[key] as? JsonPrimitive)?.takeIf { it.isString }?.content
    }
}

/** A radio choice of a dialog: the value, its label and one line that says what it does. */
data class NetworkOption(
    val choice: NetworkChoice,
    val label: String,
    val description: String,
)

/** A numbered step of "Run your own relay" or "Run your own discovery server", with an optional command. */
data class SetupStep(
    val text: String,
    val code: String? = null,
)

/** The texts of the Relay and Discovery rows and dialogs of Devices, and the address check. */
object NetworkTexts {
    const val RELAY = "Relay"
    const val DISCOVERY = "Discovery"
    const val SAME_NETWORK = "Only devices on the same network sync."
    const val ADDRESS = "Address"
    const val ADDRESS_PLACEHOLDER = "https://203.0.113.10:8443/?id=…"
    const val ADDRESS_PROBLEM = "Type the discovery address as https://<host>:<port>/?id=<server id>"
    const val PHONE_OWN_RELAY =
        "The phone connects through the own relay of your computers. Set the relay and its token on each computer."
    const val RUN_RELAY = "Run your own relay"
    const val RUN_DISCOVERY = "Run your own discovery server"
    const val PRIVACY =
        "Your devices encrypt all traffic end to end and check each other's device id. A relay or a " +
            "discovery server never sees file contents. It sees device ids, IP addresses and the traffic volume."

    val RELAY_OPTIONS =
        listOf(
            NetworkOption(NetworkChoice.NONE, "None", SAME_NETWORK),
            NetworkOption(NetworkChoice.SYNCTHING, "Syncthing relays", "Public relays of the Syncthing project."),
            NetworkOption(NetworkChoice.OWN, "Own relay", "A relay server that you run."),
        )

    val DISCOVERY_OPTIONS =
        listOf(
            NetworkOption(NetworkChoice.NONE, "None", "Devices find each other only on the same network."),
            NetworkOption(
                NetworkChoice.SYNCTHING,
                "Syncthing discovery",
                "Public discovery servers of the Syncthing project.",
            ),
            NetworkOption(NetworkChoice.OWN, "Own discovery server", "A discovery server that you run."),
        )

    private const val SERVER =
        "Use any server with a public IP address or DNS name, for example 203.0.113.10 or relay.example.com."

    val RELAY_STEPS =
        listOf(
            SetupStep("$SERVER It can also run the discovery server."),
            SetupStep("Open TCP port 22067 on the server."),
            SetupStep(
                "Run this command on the server:",
                "docker run -d --name aw-relay --restart unless-stopped -p 22067:22067 " +
                    "-v aw-relay:/var/strelaysrv syncthing/relaysrv:2.1.7 -pools=\"\" -token=<your token>",
            ),
            SetupStep(
                "Run this command. Copy the relay id from the line \"URI: relay://0.0.0.0:22067/?id=…\".",
                "docker logs aw-relay",
            ),
            SetupStep(
                "On each computer, select Own relay and type this address and the token:",
                "relay://<server address>:22067/?id=<relay id>",
            ),
        )

    val DISCOVERY_STEPS =
        listOf(
            SetupStep("$SERVER It can also run the relay."),
            SetupStep("Open TCP port 8443 on the server."),
            SetupStep(
                "Run this command on the server:",
                "docker run -d --name aw-discovery --restart unless-stopped -p 8443:8443 " +
                    "-v aw-discovery:/var/stdiscosrv syncthing/discosrv:2.1.7",
            ),
            SetupStep(
                "Run this command. Copy the device id from the line \"Loaded certificate keypair deviceId=…\".",
                "docker logs aw-discovery",
            ),
            SetupStep(
                "Type this address as the Address on each device:",
                "https://<server address>:8443/?id=<device id>",
            ),
        )

    /** A Syncthing device id: 8 groups of 7 base32 characters. */
    private const val SYNC_ID = "[A-Z2-7]{7}(?:-[A-Z2-7]{7}){7}"

    /** A host name, an IPv4 address or an IPv6 address in brackets (`shared/schema/src/network.ts`). */
    private const val HOST = "(?:[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?|\\[[0-9A-Fa-f:.]{2,45}\\])"
    private const val PORT = "(?:[1-9][0-9]{0,4})"
    private val DISCOVERY_ADDRESS = Regex("https://$HOST:$PORT/(?:\\?id=$SYNC_ID)?")

    /** True for `https://<host>:<port>/` with an optional `?id=<device id>` (`discoveryAddress` of the schema). */
    fun isDiscoveryAddress(address: String): Boolean = DISCOVERY_ADDRESS.matches(address)

    fun relayLabel(choice: NetworkChoice): String = RELAY_OPTIONS.first { it.choice == choice }.label

    fun discoveryLabel(choice: NetworkChoice): String = DISCOVERY_OPTIONS.first { it.choice == choice }.label

    /** The value of the Discovery row: the label, and the address of an own server on a second line. */
    fun discoveryValue(network: WorkspaceNetwork): String =
        listOfNotNull(
            discoveryLabel(network.discovery),
            network.discoveryAddress?.takeIf { network.discovery == NetworkChoice.OWN },
        ).joinToString("\n")

    /** True when the Devices page shows [SAME_NETWORK]: no relay and no discovery server. */
    fun sameNetworkOnly(network: WorkspaceNetwork): Boolean =
        network.relay == NetworkChoice.NONE && network.discovery == NetworkChoice.NONE

    /** The error text of the Address field, or null. An empty field shows no error until Save. */
    fun addressProblem(
        choice: NetworkChoice,
        address: String,
    ): String? =
        if (choice == NetworkChoice.OWN && address.isNotBlank() && !isDiscoveryAddress(address.trim())) {
            ADDRESS_PROBLEM
        } else {
            null
        }

    /** The choices after Save of the Relay dialog: the phone keeps no relay address and no token. */
    fun withRelay(
        current: WorkspaceNetwork,
        choice: NetworkChoice,
    ): WorkspaceNetwork = current.copy(relay = choice)

    /** The choices after Save of the Discovery dialog, or null when the address has a bad form. */
    fun withDiscovery(
        current: WorkspaceNetwork,
        choice: NetworkChoice,
        address: String,
    ): WorkspaceNetwork? =
        when (choice) {
            NetworkChoice.OWN -> {
                address
                    .trim()
                    .takeIf(
                        ::isDiscoveryAddress,
                    )?.let { current.copy(discovery = choice, discoveryAddress = it) }
            }

            else -> {
                current.copy(discovery = choice, discoveryAddress = null)
            }
        }
}

/**
 * The relay routes of the peers of one workspace: `tasks/devices/<slug>/routes.yaml` of each valid
 * device record that is not revoked (openspec sync-relay-discovery). A file counts only with a valid
 * signature of the ed25519 key of that record, the right kind, schema and slug, and a `seq` that is not
 * lower than the last accepted one. Else the reader keeps the last accepted routes of that device key.
 */
class RelayRouteReader {
    private data class Accepted(
        val key: String,
        val seq: Long,
        val routes: List<RelayRoute>,
    )

    /** The last accepted file of each `<workspace>/<slug>`, while the app runs. */
    private val accepted = ConcurrentHashMap<String, Accepted>()

    /** The routes of each device slug of [records]. */
    fun read(
        workspace: String,
        files: WorkspaceFiles,
        records: List<JsonObject>,
    ): Map<String, List<RelayRoute>> =
        records
            .mapNotNull { record ->
                val slug = record.text("slug") ?: return@mapNotNull null
                val key = (record["keys"] as? JsonObject)?.text("ed25519") ?: return@mapNotNull null
                if (record.text("kind") != "device" || (record["revoked"] as? JsonPrimitive)?.content == "true") {
                    return@mapNotNull null
                }
                val id = "$workspace/$slug"
                val last = accepted[id]?.takeIf { it.key == key }
                val fresh = parse(files, slug, key)
                val chosen = if (fresh != null && (last == null || fresh.seq >= last.seq)) fresh else last
                if (chosen != null) accepted[id] = chosen
                chosen?.let { slug to it.routes }
            }.toMap()

    private fun parse(
        files: WorkspaceFiles,
        slug: String,
        key: String,
    ): Accepted? {
        val public = Encoding.fromBase64OrNull(key)?.takeIf { it.size == ED25519_PUBLIC } ?: return null
        val text = runCatching { files.readText(path(slug)) }.getOrNull() ?: return null
        val raw =
            try {
                DocumentReader.parseYaml(text) as? JsonObject
            } catch (_: DocumentException) {
                null
            } ?: return null
        // The generated class checks the kind `device-routes`, the schema 1 and the form of each address.
        val doc = runCatching { AwJson.decodeFromJsonElement(DeviceRoutesV1.serializer(), raw) }.getOrNull()
        if (doc == null || doc.slug != slug) return null
        if (!Records.verifyRoutes(raw, public)) return null
        val routes = doc.relays.mapNotNull { r -> NetworkChoice.of(r.kind)?.let { RelayRoute(it, r.address) } }
        return Accepted(key, doc.seq, routes)
    }

    companion object {
        private const val ED25519_PUBLIC = 32

        fun path(slug: String): String = "tasks/devices/$slug/routes.yaml"

        private fun JsonObject.text(key: String): String? =
            (this[key] as? JsonPrimitive)?.takeIf { it.isString }?.content
    }
}
