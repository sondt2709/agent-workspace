package com.agentworkspace.control

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull

/** A linked folder of the knowledge and its state on each computer (openspec knowledge-linked-folders). */
data class LinkedFolderRow(
    val id: String,
    val name: String,
    /** "ubuntu-01: Syncing", in the order of the devices. */
    val states: List<String>,
)

/**
 * The linked folders of the Devices screen, from the `health.yaml` of each computer. The phone shows only
 * their state: it does not get the files.
 */
object LinkedFolders {
    private data class Entry(
        val id: String,
        val name: String,
        val state: String,
    )

    /** The folders by name. A revoked device does not count. */
    fun rows(snapshot: WorkspaceSnapshot): List<LinkedFolderRow> =
        snapshot.devices
            .filterNot { it.revoked }
            .flatMap { device ->
                (snapshot.health[device.slug]?.get("linked_folders") as? JsonArray)
                    .orEmpty()
                    .mapNotNull { entry(it as? JsonObject) }
                    .map { device.slug to it }
            }.groupBy { (_, entry) -> entry.id }
            .map { (id, entries) ->
                LinkedFolderRow(
                    id = id,
                    name = entries.first().second.name,
                    states = entries.map { (slug, entry) -> "$slug: ${Texts.linkedFolderState(entry.state)}" },
                )
            }.sortedBy { it.name.lowercase() }

    private fun entry(folder: JsonObject?): Entry? {
        fun text(key: String) = (folder?.get(key) as? JsonPrimitive)?.contentOrNull
        val id = text("id") ?: return null
        val name = text("name") ?: return null
        return text("state")?.let { Entry(id, name, it) }
    }
}
