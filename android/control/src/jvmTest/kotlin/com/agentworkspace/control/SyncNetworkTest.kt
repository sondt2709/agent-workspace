package com.agentworkspace.control

import com.agentworkspace.engine.NetworkChoice
import com.agentworkspace.engine.RelayRoute
import com.agentworkspace.engine.WorkspaceNetwork
import com.agentworkspace.identity.Crypto
import com.agentworkspace.identity.Encoding
import com.agentworkspace.identity.Records
import com.agentworkspace.shared.files.NioWorkspaceFiles
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonObject
import java.nio.file.Files
import java.nio.file.Path
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** The Relay and Discovery choices of the phone, the routes files and the peer routes (sync-relay-discovery). */
class SyncNetworkTest {
    private val relayId = "AAAAAAA-BBBBBBB-CCCCCCC-DDDDDDD-EEEEEEE-FFFFFFF-GGGGGGG-HHHHHHH"
    private val mac = "CLYYKI3-6JVFTIF-CRK4YG6-AE5MVQQ-C2JKFAK-CS45ZZF-4RQXQCT-GNZA4QG"
    private val server = "MWAQSX5-ZFSDHGU-35OVA2B-KC7KOTN-6WWXH2J-T652RXX-EB32OIJ-N5QZ2A5"
    private val own = "relay://203.0.113.10:22067/?id=$relayId"
    private val pool = "relay://198.51.100.7:443/?id=$relayId"

    private val serverSecret = ByteArray(32) { it.toByte() }
    private val otherSecret = ByteArray(32) { (it + 1).toByte() }
    private val serverKey = Encoding.toBase64(Crypto.ed25519Public(serverSecret))

    private fun record(
        slug: String,
        sync: String,
        key: String,
        revoked: Boolean = false,
    ): JsonObject =
        buildJsonObject {
            put("kind", "device")
            put("slug", slug)
            put("role", "remote")
            putJsonObject("keys") { put("ed25519", key) }
            put("sync_device_id", sync)
            put("revoked", revoked)
            put("addresses", buildJsonArray { add(JsonPrimitive("tcp://192.0.2.10:22300")) })
        }

    private fun routes(
        slug: String,
        seq: Int,
        relays: List<Pair<String, String>>,
    ): JsonObject =
        buildJsonObject {
            put("kind", "device-routes")
            put("schema", 1)
            put("slug", slug)
            put("seq", seq)
            put(
                "relays",
                buildJsonArray {
                    relays.forEach { (kind, address) ->
                        add(
                            buildJsonObject {
                                put("kind", kind)
                                put("address", address)
                            },
                        )
                    }
                },
            )
            put("updated_at", "2026-11-29T12:00:00.000Z")
        }

    /** Writes a routes file as YAML (a JSON text is a YAML 1.2 text). */
    private fun write(
        root: Path,
        slug: String,
        file: JsonObject,
    ) {
        val path = root.resolve(RelayRouteReader.path(slug))
        Files.createDirectories(path.parent)
        Files.write(path, file.toString().encodeToByteArray())
    }

    @Test
    fun aMissingOrBadChoiceFileIsNone() {
        val dir = Files.createTempDirectory("aw-network-")
        val store = NetworkChoiceStore(dir)
        assertEquals(WorkspaceNetwork(), store.read("ws1"))
        for (bad in listOf(
            "not json",
            """{"relay":"tor","discovery":"none","discovery_address":null}""",
            """{"relay":"own","discovery":"own","discovery_address":"http://203.0.113.10:8443/"}""",
            """{"relay":"own","discovery":"own","discovery_address":null}""",
        )) {
            Files.write(dir.resolve("ws1.json"), bad.encodeToByteArray())
            assertEquals(WorkspaceNetwork(), store.read("ws1"), bad)
        }
    }

    @Test
    fun keepsTheChoicesOfEachWorkspace() {
        val dir = Files.createTempDirectory("aw-network-")
        val store = NetworkChoiceStore(dir)
        val address = "https://203.0.113.10:8443/?id=$relayId"
        val first = WorkspaceNetwork(NetworkChoice.OWN, NetworkChoice.OWN, address)
        store.write("ws1", first)
        store.write("ws2", WorkspaceNetwork(NetworkChoice.SYNCTHING, NetworkChoice.NONE, address))
        assertEquals(first, store.read("ws1"))
        // A discovery address stays only with Discovery own.
        assertEquals(WorkspaceNetwork(NetworkChoice.SYNCTHING, NetworkChoice.NONE), store.read("ws2"))
        assertEquals(listOf(first, WorkspaceNetwork(), store.read("ws2")), store.all(listOf("ws1", "ws3", "ws2")))
        val saved = Json.parseToJsonElement(Files.readAllBytes(dir.resolve("ws1.json")).decodeToString())
        assertEquals(
            buildJsonObject {
                put("relay", "own")
                put("discovery", "own")
                put("discovery_address", address)
            },
            saved,
        )
    }

    @Test
    fun checksTheDiscoveryAddress() {
        for (good in listOf(
            "https://203.0.113.10:8443/",
            "https://relay.example.com:8443/?id=$relayId",
            "https://[2001:db8::1]:8443/",
        )) {
            assertTrue(NetworkTexts.isDiscoveryAddress(good), good)
        }
        for (bad in listOf(
            "http://203.0.113.10:8443/",
            "https://203.0.113.10/",
            "https://203.0.113.10:8443",
            "https://203.0.113.10:8443/?id=abc",
            "https://203.0.113.10:8443/path",
            "https://203.0.113.10:8443/\n",
            "relay://203.0.113.10:22067/?id=$relayId",
        )) {
            assertFalse(NetworkTexts.isDiscoveryAddress(bad), bad)
        }
        val current = WorkspaceNetwork(NetworkChoice.OWN)
        assertNull(NetworkTexts.withDiscovery(current, NetworkChoice.OWN, "https://203.0.113.10/"))
        assertEquals(
            NetworkTexts.ADDRESS_PROBLEM,
            NetworkTexts.addressProblem(NetworkChoice.OWN, "https://203.0.113.10/"),
        )
        assertNull(NetworkTexts.addressProblem(NetworkChoice.OWN, ""))
        assertNull(NetworkTexts.addressProblem(NetworkChoice.NONE, "bad"))
        assertEquals(
            WorkspaceNetwork(NetworkChoice.OWN, NetworkChoice.OWN, "https://203.0.113.10:8443/"),
            NetworkTexts.withDiscovery(current, NetworkChoice.OWN, " https://203.0.113.10:8443/ "),
        )
        assertEquals(
            WorkspaceNetwork(NetworkChoice.OWN, NetworkChoice.SYNCTHING),
            NetworkTexts.withDiscovery(current.copy(discoveryAddress = "x"), NetworkChoice.SYNCTHING, "x"),
        )
        assertEquals(WorkspaceNetwork(NetworkChoice.NONE), NetworkTexts.withRelay(current, NetworkChoice.NONE))
    }

    @Test
    fun labelsTheRows() {
        assertEquals("Syncthing relays", NetworkTexts.relayLabel(NetworkChoice.SYNCTHING))
        assertEquals("Own relay", NetworkTexts.relayLabel(NetworkChoice.OWN))
        assertEquals("None", NetworkTexts.discoveryLabel(NetworkChoice.NONE))
        val address = "https://203.0.113.10:8443/"
        assertEquals(
            "Own discovery server\n$address",
            NetworkTexts.discoveryValue(WorkspaceNetwork(discovery = NetworkChoice.OWN, discoveryAddress = address)),
        )
        assertEquals(
            "Syncthing discovery",
            NetworkTexts.discoveryValue(WorkspaceNetwork(discovery = NetworkChoice.SYNCTHING)),
        )
        assertTrue(NetworkTexts.sameNetworkOnly(WorkspaceNetwork()))
        assertFalse(NetworkTexts.sameNetworkOnly(WorkspaceNetwork(relay = NetworkChoice.OWN)))
        assertEquals(
            listOf(NetworkChoice.NONE, NetworkChoice.SYNCTHING, NetworkChoice.OWN),
            NetworkTexts.RELAY_OPTIONS.map { it.choice },
        )
        assertTrue(
            NetworkTexts.RELAY_STEPS.any {
                it.code?.contains("syncthing/relaysrv:2.1.7 -pools=\"\" -token=") ==
                    true
            },
        )
        assertTrue(NetworkTexts.DISCOVERY_STEPS.any { it.code?.contains("syncthing/discosrv:2.1.7") == true })
    }

    @Test
    fun acceptsOnlyARoutesFileOfTheDeviceKey() {
        val root = Files.createTempDirectory("aw-routes-")
        val files = NioWorkspaceFiles(root)
        val reader = RelayRouteReader()
        val records = listOf(record("ubuntu-01", server, serverKey))
        assertEquals(emptyMap(), reader.read("ws1", files, records))

        write(root, "ubuntu-01", Records.signRoutes(routes("ubuntu-01", 2, listOf("own" to own)), serverSecret))
        val valid = mapOf("ubuntu-01" to listOf(RelayRoute(NetworkChoice.OWN, own)))
        assertEquals(valid, reader.read("ws1", files, records))

        // A forged file, a lower seq, another slug and a bad address: the reader keeps the last valid file.
        val forged = Records.signRoutes(routes("ubuntu-01", 3, listOf("own" to pool)), otherSecret)
        val older = Records.signRoutes(routes("ubuntu-01", 1, listOf("own" to pool)), serverSecret)
        val otherSlug = Records.signRoutes(routes("mac-mini-lab", 4, listOf("own" to pool)), serverSecret)
        val badAddress =
            Records.signRoutes(routes("ubuntu-01", 5, listOf("own" to "relay://203.0.113.10:22067/")), serverSecret)
        for (file in listOf(forged, older, otherSlug, badAddress)) {
            write(root, "ubuntu-01", file)
            assertEquals(valid, reader.read("ws1", files, records), file.toString())
        }
        // A new reader (the app started again) accepts no forged file.
        write(root, "ubuntu-01", forged)
        assertEquals(emptyMap(), RelayRouteReader().read("ws1", files, records))

        // A higher seq replaces the routes; a revoked record has no routes.
        write(root, "ubuntu-01", Records.signRoutes(routes("ubuntu-01", 6, listOf("syncthing" to pool)), serverSecret))
        assertEquals(
            mapOf("ubuntu-01" to listOf(RelayRoute(NetworkChoice.SYNCTHING, pool))),
            reader.read("ws1", files, records),
        )
        assertEquals(
            emptyMap(),
            reader.read("ws1", files, listOf(record("ubuntu-01", server, serverKey, revoked = true))),
        )
    }

    @Test
    fun givesEachPeerTheRoutesThatTheRelayChoiceAllows() {
        val mine = record("pixel-9", "5NRSCRM-EBSEQFK-QNF5TAK-VWPOCL5-ZSWAWL3-RGEZFBQ-4Z53HNX-4RPKHQV", "p")
        val records = listOf(mine, record("ubuntu-01", server, serverKey), record("mac-mini-lab", mac, "m"))
        val routes =
            mapOf(
                "ubuntu-01" to listOf(RelayRoute(NetworkChoice.SYNCTHING, pool), RelayRoute(NetworkChoice.OWN, own)),
            )
        val direct = listOf("tcp://192.0.2.10:22300", "dynamic")

        fun addresses(vararg workspaces: WorkspaceRecords): Map<String, List<String>> =
            RecordPeers.plan(workspaces.toList(), "pixel-9")!!.associate { it.device to it.addresses }

        assertEquals(
            mapOf("mac-mini-lab" to direct, "ubuntu-01" to direct + own),
            addresses(WorkspaceRecords(records, WorkspaceNetwork(relay = NetworkChoice.OWN), routes)),
        )
        assertEquals(
            mapOf("mac-mini-lab" to direct, "ubuntu-01" to direct),
            addresses(WorkspaceRecords(records, WorkspaceNetwork(), routes)),
        )
        // ubuntu-01 is a peer of both workspaces: it gets the routes of each Relay choice.
        val side = listOf(mine, record("ubuntu-01", server, serverKey))
        assertEquals(
            direct + own + pool,
            addresses(
                WorkspaceRecords(records, WorkspaceNetwork(relay = NetworkChoice.OWN), routes),
                WorkspaceRecords(side, WorkspaceNetwork(relay = NetworkChoice.SYNCTHING), routes),
            ).getValue("ubuntu-01"),
        )
        // A workspace where ubuntu-01 is no peer allows no route of it.
        val macOnly = listOf(mine, record("mac-mini-lab", mac, "m"))
        assertEquals(
            direct,
            addresses(
                WorkspaceRecords(side, WorkspaceNetwork(), routes),
                WorkspaceRecords(macOnly, WorkspaceNetwork(relay = NetworkChoice.OWN), routes),
            ).getValue("ubuntu-01"),
        )
        assertNull(RecordPeers.plan(listOf(WorkspaceRecords(emptyList())), "pixel-9"))
    }
}
