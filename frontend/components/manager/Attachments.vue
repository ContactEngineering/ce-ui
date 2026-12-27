<script setup lang="ts">
/**
 * A file manager for the attachments of a dataset or a measurement: a sortable,
 * searchable table of the files, with upload (button or drag and drop onto the
 * table), download, rename, a note per file and deletion of one or many files.
 */

import axios from "axios";
import {computed, nextTick, onMounted, ref, watch} from "vue";

import {
    BAlert,
    BButton,
    BFormCheckbox,
    BFormInput,
    BFormTextarea,
    BInputGroup,
    BInputGroupText,
    BModal,
    BProgress,
} from "bootstrap-vue-next";

import {useToast} from "@/composables/toast";
import {useUnsavedChanges} from "@/composables/unsavedChanges";
import {
    type Attachment,
    type AttachmentSortKey,
    fileIcon,
    filenameProblem,
    filterAttachments,
    isUploaded,
    sortAttachments,
    stemSelection,
    totalSize,
    uniqueFilename,
} from "@/utils/attachments";
import Toolbar from "@/components/ui/Toolbar.vue";
import {triggerBlobDownload} from "@/utils/download";
import {formatDateTime, prettyBytes} from "@/utils/formatting";
import {createFileManifest, uploadFile} from "@/utils/upload";

const props = defineProps({
    attachmentsUrl: String,
    permission: String
});

const attachmentCount = defineModel("attachmentCount", {
    type: Number,
    default: 0
});

const toast = useToast();

// The folder. The API lists it as `{filename: manifest}`; kept here as a list,
// since a filename makes a poor object key (think `__proto__`) and changes on
// rename. Everything else refers to attachments by their ID.
const list = ref<Attachment[]>([]);
const loading = ref(true);
// Whether the folder has been listed, without which new names cannot be chosen
const loaded = ref(false);

// Uploads in flight, by a key of their own
const uploads = ref<Record<string, { filename: string, progress: number }>>({});

// Names that renames in flight will take, by a key per rename (one file may
// have more than one rename queued)
const renameTargets = ref<Map<number, string>>(new Map());
let renameCount = 0;

const query = ref("");
const sortKey = ref<AttachmentSortKey>("name");
const ascending = ref(true);
const selected = ref<Set<number>>(new Set());

const renaming = ref<number | null>(null);
const newName = ref("");
const renameInput = ref(null);

const noteId = ref<number | null>(null);
const noteText = ref("");

const deleteIds = ref<number[]>([]);
const deleteModal = ref(false);

const dragDepth = ref(0);
const fileInput = ref<HTMLInputElement | null>(null);

// Names of the people who uploaded files, by the URL of the user
const userNames = ref<Record<string, string>>({});

const isEditable = computed(() => ['edit', 'full'].includes(props.permission));
const canUpload = computed(() => isEditable.value && loaded.value);

// A name is taken by a file, by an upload from the moment it starts, and by a
// rename from the moment it is sent
const takenNames = computed(() => new Set([
    ...list.value.map(a => a.filename),
    ...Object.values(uploads.value).map(upload => upload.filename),
    ...renameTargets.value.values(),
]));
const visible = computed(() =>
    sortAttachments(filterAttachments(list.value, query.value), sortKey.value, ascending.value));
const allVisibleSelected = computed(() =>
    visible.value.length > 0 && visible.value.every(a => selected.value.has(a.id)));
const renamingAttachment = computed(() => renaming.value == null ? null : byId(renaming.value));
const renameProblem = computed(() => renamingAttachment.value == null
    ? null
    : filenameProblem(newName.value, takenNames.value, renamingAttachment.value.filename));
const isUploading = computed(() => Object.keys(uploads.value).length > 0);
const noteAttachment = computed(() => noteId.value == null ? null : byId(noteId.value));

// A rename or a note is only saved with Save; leaving the page asks first
useUnsavedChanges(() =>
    (renamingAttachment.value != null && newName.value.trim() !== renamingAttachment.value.filename)
    || (noteAttachment.value != null && noteText.value.trim() !== (noteAttachment.value.note ?? "").trim()));
const deleteNames = computed(() =>
    deleteIds.value.map(id => byId(id)?.filename).filter(name => name != null));

onMounted(refreshAttachments);
watch(() => props.attachmentsUrl, () => {
    // Another folder: its names are not known yet
    loaded.value = false;
    refreshAttachments();
});

function showError(title: string, error: any) {
    const detail = error?.response?.data;
    const body = typeof detail === "object" && detail != null
        ? Object.values(detail).flat().join(" ")
        : error?.message;
    toast.create({title, body, variant: "danger"})?.show();
    console.error(error);
}

function byId(id: number): Attachment | null {
    return list.value.find(a => a.id === id) ?? null;
}

// Counts the changes made here, so that a listing can tell whether it is stale
let edits = 0;

function setList(attachments: Attachment[]) {
    list.value = attachments;
    attachmentCount.value = attachments.length;
    // Forget the selection of files that are gone
    const ids = new Set(attachments.map(a => a.id));
    selected.value = new Set([...selected.value].filter(id => ids.has(id)));
    fetchUserNames();
}

/**
 * Put a manifest in place of the attachment with its ID. A response for an
 * attachment that is gone in the meantime is dropped, so it cannot bring the
 * file back; a new one is added only if `add` is set.
 */
function applyManifest(manifest: Attachment, add = false) {
    edits++;
    if (byId(manifest.id) != null) {
        setList(list.value.map(a => a.id === manifest.id ? manifest : a));
    } else if (add) {
        setList([...list.value, manifest]);
    }
}

function removeById(id: number) {
    edits++;
    setList(list.value.filter(a => a.id !== id));
}

// Changes to one attachment run one after the other, so that each request
// starts from the state the previous one left
const pending = new Map<number, Promise<unknown>>();

function mutate<T>(id: number, request: (attachment: Attachment) => Promise<T>): Promise<T | null> {
    const previous = pending.get(id) ?? Promise.resolve();
    const next = previous.catch(() => {}).then(() => {
        const attachment = byId(id);
        // Deleted while waiting its turn
        return attachment == null ? null : request(attachment);
    });
    pending.set(id, next);
    next.catch(() => {}).finally(() => {
        if (pending.get(id) === next) {
            pending.delete(id);
        }
    });
    return next;
}

// Only the latest listing counts
let listing = 0;

async function refreshAttachments() {
    if (props.attachmentsUrl == null) {
        return;
    }
    const request = ++listing;
    loading.value = true;
    try {
        // A listing that crossed a change made here may predate it; ask again
        let folder: Record<string, Attachment>;
        let before: number;
        do {
            before = edits;
            folder = (await axios.get(props.attachmentsUrl)).data;
            if (request !== listing) {
                return;
            }
        } while (before !== edits);
        setList(Object.values(folder));
        loaded.value = true;
    } catch (error) {
        if (request === listing) {
            showError("Error while listing attachments", error);
        }
    } finally {
        if (request === listing) {
            loading.value = false;
        }
    }
}

function fetchUserNames() {
    const urls = new Set(list.value.map(a => a.uploaded_by).filter(url => url != null));
    for (const url of urls) {
        if (url in userNames.value) {
            continue;
        }
        userNames.value[url] = "";  // Asked for, not known yet
        axios.get(url).then(response => {
            userNames.value[url] = response.data.name;
        }).catch(() => {
            // Not worth an error: the user may not be visible to us
        });
    }
}

//
// Sorting and selection
//

function sortBy(key: AttachmentSortKey) {
    if (sortKey.value === key) {
        ascending.value = !ascending.value;
    } else {
        sortKey.value = key;
        // Newest and largest first is what one looks for
        ascending.value = key === "name";
    }
}

function sortIcon(key: AttachmentSortKey): string {
    if (sortKey.value !== key) {
        return "fa-sort text-body-tertiary";
    }
    return ascending.value ? "fa-caret-up" : "fa-caret-down";
}

function toggleSelected(id: number, value: boolean) {
    const next = new Set(selected.value);
    value ? next.add(id) : next.delete(id);
    selected.value = next;
}

function toggleAll(value: boolean) {
    selected.value = value ? new Set(visible.value.map(a => a.id)) : new Set();
}

//
// Upload
//

function chooseFiles() {
    if (canUpload.value) {
        fileInput.value?.click();
    }
}

function onFilesChosen(event: Event) {
    const input = event.target as HTMLInputElement;
    uploadFiles([...(input.files ?? [])]);
    // Choosing the same file again should upload it again
    input.value = "";
}

function onDragEnter(event: DragEvent) {
    if (canUpload.value && event.dataTransfer?.types.includes("Files")) {
        dragDepth.value++;
    }
}

function onDragLeave() {
    dragDepth.value = Math.max(0, dragDepth.value - 1);
}

function onDrop(event: DragEvent) {
    dragDepth.value = 0;
    if (canUpload.value) {
        uploadFiles([...(event.dataTransfer?.files ?? [])]);
    }
}

async function uploadFiles(files: File[]) {
    // Names are claimed up front, so that two files of the same name dropped
    // together do not collide
    const taken = new Set(takenNames.value);
    await Promise.all(files.map(file => {
        const filename = uniqueFilename(file.name, taken);
        taken.add(filename);
        return uploadOne(file, filename);
    }));
}

async function uploadOne(file: File, filename: string) {
    const key = `${filename}-${Math.random()}`;
    uploads.value[key] = {filename, progress: 0};
    let manifest = null;
    let stored = false;
    try {
        manifest = (await createFileManifest({folderUrl: props.attachmentsUrl, fileName: filename})).data;
        await uploadFile({
            uploadInstructions: manifest.upload_instructions,
            file,
            onUploadProgress: e => {
                if (uploads.value[key] != null && e.total) {
                    uploads.value[key].progress = e.loaded / e.total * 100;
                }
            }
        });
        stored = true;
        // Fetching the manifest again confirms the upload and yields the link
        applyManifest((await axios.get(manifest.url)).data, true);
    } catch (error) {
        if (stored) {
            // The file arrived; only reading it back failed. Keep it, listed
            // as incomplete until the next listing confirms it.
            showError(`Error while reading back "${filename}"`, error);
            applyManifest(manifest, true);
        } else {
            showError(`Error while uploading "${filename}"`, error);
            if (manifest != null) {
                // Leave no file behind that never arrived. Should that fail,
                // list it, so that it can be deleted by hand.
                try {
                    await axios.delete(manifest.url);
                    // A listing may have picked it up meanwhile
                    removeById(manifest.id);
                } catch {
                    applyManifest(manifest, true);
                }
            }
        }
    } finally {
        delete uploads.value[key];
    }
}

//
// Download
//

const downloading = ref<Set<number>>(new Set());

async function download(attachment: Attachment) {
    // Storage keeps a file under the name it was uploaded with; fetching it
    // here saves it under its current name. A bare `fetch`, since the file may
    // live in an object store that does not want this site's credentials.
    downloading.value = new Set(downloading.value).add(attachment.id);
    try {
        const response = await fetch(attachment.file);
        if (!response.ok) {
            throw new Error(`${response.status} ${response.statusText}`);
        }
        triggerBlobDownload(attachment.filename, await response.blob());
    } catch (error) {
        // Storage that does not allow this origin can still be opened
        // directly. In this tab: after the wait, a new window would count as
        // a pop-up and be blocked.
        console.error(error);
        window.location.assign(attachment.file);
    } finally {
        const next = new Set(downloading.value);
        next.delete(attachment.id);
        downloading.value = next;
    }
}

//
// Rename
//

function startRename(attachment: Attachment) {
    if (renaming.value != null) {
        return;  // One rename at a time; the open one ends with Save or Discard
    }
    renaming.value = attachment.id;
    newName.value = attachment.filename;
    nextTick(() => {
        const input = renameInput.value?.[0]?.$el ?? renameInput.value?.[0];
        if (input instanceof HTMLInputElement) {
            input.focus();
            input.setSelectionRange(...stemSelection(attachment.filename));
        }
    });
}

function cancelRename() {
    renaming.value = null;
}

function finishRename() {
    const attachment = renamingAttachment.value;
    if (attachment == null) {
        renaming.value = null;
        return;
    }
    const name = newName.value.trim();
    if (name === attachment.filename) {
        renaming.value = null;
        return;
    }
    if (renameProblem.value != null) {
        return;
    }
    const id = attachment.id;
    renaming.value = null;
    const key = ++renameCount;
    renameTargets.value = new Map(renameTargets.value).set(key, name);
    mutate(id, current => axios.patch(current.url, {filename: name})).then(response => {
        if (response != null) {
            applyManifest(response.data);
        }
    }).catch(error => {
        showError("Error while renaming", error);
    }).finally(() => {
        const next = new Map(renameTargets.value);
        next.delete(key);
        renameTargets.value = next;
    });
}

//
// Note
//

function editNote(attachment: Attachment) {
    noteId.value = attachment.id;
    noteText.value = attachment.note ?? "";
}

function saveNote() {
    const id = noteId.value;
    if (id == null) {
        return;
    }
    noteId.value = null;
    const note = noteText.value.trim();
    mutate(id, attachment => axios.patch(attachment.url, {note})).then(response => {
        if (response != null) {
            applyManifest(response.data);
        }
    }).catch(error => {
        showError("Error while saving the note", error);
    });
}

//
// Delete
//

function askDelete(ids: number[]) {
    deleteIds.value = ids;
    deleteModal.value = true;
}

async function deleteAttachments() {
    const ids = deleteIds.value;
    deleteModal.value = false;
    await Promise.all(ids.map(id => {
        const filename = byId(id)?.filename;
        return mutate(id, attachment => axios.delete(attachment.url)).then(() => {
            removeById(id);
        }).catch(error => {
            showError(`Error while deleting "${byId(id)?.filename ?? filename}"`, error);
        });
    }));
}

defineExpose({refreshAttachments});
</script>

<template>
    <div class="attachments"
         @dragenter.prevent="onDragEnter"
         @dragover.prevent
         @dragleave.prevent="onDragLeave"
         @drop.prevent="onDrop">
        <input ref="fileInput" class="d-none" type="file" multiple @change="onFilesChosen">

        <Toolbar>
            <template #start>
                <BInputGroup size="sm" class="toolbar-search">
                    <BInputGroupText><i class="fa-solid fa-magnifying-glass"></i></BInputGroupText>
                    <BFormInput v-model="query" type="search" placeholder="Search names and notes"
                                aria-label="Search attachments"/>
                </BInputGroup>
                <span v-if="isEditable && selected.size > 0" class="small text-body-secondary">
                    {{ selected.size }} selected
                </span>
            </template>
            <BButton v-if="isEditable && selected.size > 0" size="sm" variant="outline-danger"
                     @click="askDelete([...selected])">
                <i class="fa-solid fa-trash me-1"></i>Delete
            </BButton>
            <BButton v-if="isEditable" size="sm" variant="primary"
                     :disabled="!canUpload" @click="chooseFiles">
                <i class="fa-solid fa-upload me-1"></i>Upload files
            </BButton>
        </Toolbar>

        <div class="position-relative">
            <!-- Shown while files are dragged over the manager -->
            <div v-if="dragDepth > 0"
                 class="attachments-drop-overlay rounded d-flex align-items-center justify-content-center">
                <span class="fs-5"><i class="fa-solid fa-cloud-arrow-up me-2"></i>Drop to attach</span>
            </div>

            <!-- Empty folder -->
            <div v-if="!loading && list.length === 0 && !isUploading"
                 class="attachments-empty rounded text-center text-body-secondary py-5 px-3"
                 :class="{ 'attachments-empty-editable': isEditable }">
                <div class="mb-1">No attachments yet.</div>
                <div v-if="isEditable" class="small">
                    Drop files here or
                    <a href="#" @click.prevent="chooseFiles">choose files</a>
                    to attach spec sheets, images, reports or any other document.
                </div>
            </div>

            <!-- Scrolls sideways rather than squeezing the names on narrow screens -->
            <div v-else class="table-responsive">
                <table class="table table-hover align-middle attachments-table mb-1">
                    <thead>
                    <tr class="small text-body-secondary">
                        <th v-if="isEditable" class="attachments-check">
                            <BFormCheckbox :model-value="allVisibleSelected"
                                           :disabled="visible.length === 0"
                                           aria-label="Select all"
                                           @update:model-value="toggleAll"/>
                        </th>
                        <th>
                            <button class="attachments-sort" @click="sortBy('name')">
                                Name <i class="fa-solid" :class="sortIcon('name')"></i>
                            </button>
                        </th>
                        <th class="text-end attachments-size">
                            <button class="attachments-sort" @click="sortBy('size')">
                                Size <i class="fa-solid" :class="sortIcon('size')"></i>
                            </button>
                        </th>
                        <th class="d-none d-md-table-cell attachments-date">
                            <button class="attachments-sort" @click="sortBy('created')">
                                Uploaded <i class="fa-solid" :class="sortIcon('created')"></i>
                            </button>
                        </th>
                        <th class="attachments-actions"><span class="visually-hidden">Actions</span></th>
                    </tr>
                    </thead>
                    <tbody>
                    <tr v-for="upload in uploads" :key="upload.filename">
                        <td v-if="isEditable"></td>
                        <td>
                            <i class="fa-solid fa-file-arrow-up fa-fw me-2 text-body-secondary"></i>
                            <span class="text-body-secondary">{{ upload.filename }}</span>
                            <BProgress class="mt-1 attachments-progress" :value="upload.progress" animated/>
                        </td>
                        <td class="text-end small text-body-secondary">{{ Math.round(upload.progress) }}%</td>
                        <td class="d-none d-md-table-cell small text-body-secondary">Uploading…</td>
                        <td></td>
                    </tr>
                    <tr v-for="attachment in visible" :key="attachment.id"
                        :class="{ 'table-active': selected.has(attachment.id) }">
                        <td v-if="isEditable" class="attachments-check">
                            <BFormCheckbox :model-value="selected.has(attachment.id)"
                                           :aria-label="`Select ${attachment.filename}`"
                                           @update:model-value="value => toggleSelected(attachment.id, value)"/>
                        </td>
                        <td class="attachments-name">
                            <div class="d-flex align-items-center">
                                <i class="fa-regular fa-fw me-2 text-body-secondary"
                                   :class="fileIcon(attachment.filename)"></i>
                                <template v-if="renaming === attachment.id">
                                    <!-- Saved with Save (or Enter), discarded with
                                         Discard (or Escape); leaving the field
                                         does neither -->
                                    <div class="flex-grow-1">
                                        <div class="d-flex align-items-center gap-1">
                                            <BFormInput ref="renameInput" v-model="newName" size="sm"
                                                        :state="renameProblem == null ? null : false"
                                                        aria-label="New name"
                                                        @keydown.enter.prevent="finishRename"
                                                        @keydown.esc.prevent="cancelRename"/>
                                            <BButton size="sm" variant="outline-danger" @click="cancelRename">
                                                Discard
                                            </BButton>
                                            <BButton size="sm" variant="primary"
                                                     :disabled="renameProblem != null"
                                                     @click="finishRename">
                                                Save
                                            </BButton>
                                        </div>
                                        <div v-if="renameProblem" class="small text-danger">{{ renameProblem }}</div>
                                    </div>
                                </template>
                                <template v-else>
                                    <a v-if="isUploaded(attachment)" :href="attachment.file"
                                       class="text-truncate" :title="attachment.filename"
                                       target="_blank" rel="noopener">{{ attachment.filename }}</a>
                                    <span v-else class="text-truncate text-body-secondary"
                                          :title="attachment.filename">{{ attachment.filename }}</span>
                                    <span v-if="!isUploaded(attachment)"
                                          class="badge text-bg-warning ms-2">Upload incomplete</span>
                                </template>
                            </div>
                            <div v-if="attachment.note && renaming !== attachment.id"
                                 class="small text-body-secondary attachments-note"
                                 :title="attachment.note">
                                {{ attachment.note }}
                            </div>
                        </td>
                        <td class="text-end small text-nowrap">
                            {{ attachment.size == null ? "—" : prettyBytes(attachment.size) }}
                        </td>
                        <td class="d-none d-md-table-cell small text-nowrap">
                            {{ formatDateTime(attachment.created) }}
                            <div v-if="attachment.uploaded_by && userNames[attachment.uploaded_by]"
                                 class="text-body-secondary text-truncate">
                                {{ userNames[attachment.uploaded_by] }}
                            </div>
                        </td>
                        <td class="text-end text-nowrap attachments-actions">
                            <BButton v-if="isUploaded(attachment)" size="sm" variant="link"
                                     title="Download" :aria-label="`Download ${attachment.filename}`"
                                     :disabled="downloading.has(attachment.id)"
                                     @click="download(attachment)">
                                <i class="fa-solid"
                                   :class="downloading.has(attachment.id) ? 'fa-spinner fa-spin' : 'fa-download'"></i>
                            </BButton>
                            <template v-if="isEditable">
                                <BButton size="sm" variant="link" title="Rename"
                                         :aria-label="`Rename ${attachment.filename}`"
                                         :disabled="renaming != null"
                                         @click="startRename(attachment)">
                                    <i class="fa-solid fa-pen"></i>
                                </BButton>
                                <BButton size="sm" variant="link" title="Edit note"
                                         :aria-label="`Edit note of ${attachment.filename}`"
                                         @click="editNote(attachment)">
                                    <i class="fa-regular fa-note-sticky"></i>
                                </BButton>
                                <BButton size="sm" variant="link" class="text-danger" title="Delete"
                                         :aria-label="`Delete ${attachment.filename}`"
                                         @click="askDelete([attachment.id])">
                                    <i class="fa-solid fa-trash"></i>
                                </BButton>
                            </template>
                        </td>
                    </tr>
                    <tr v-if="visible.length === 0 && !isUploading">
                        <td :colspan="isEditable ? 5 : 4" class="text-center small text-body-secondary py-3">
                            No attachment matches “{{ query }}”.
                        </td>
                    </tr>
                    </tbody>
                </table>
            </div>
            <div v-if="list.length > 0" class="small text-body-secondary">
                {{ list.length }} {{ list.length === 1 ? "file" : "files" }},
                {{ prettyBytes(totalSize(list)) }}
                <span v-if="isEditable"> · Drop files onto the list to attach them</span>
            </div>
        </div>
    </div>

    <BModal v-model="deleteModal" centered title="Delete attachments"
            ok-title="Delete" ok-variant="danger" cancel-title="Cancel"
            @ok="deleteAttachments">
        <p class="mb-2">
            {{ deleteNames.length === 1 ? "Delete this file?" : `Delete these ${deleteNames.length} files?` }}
            This cannot be undone.
        </p>
        <ul class="mb-0">
            <li v-for="name in deleteNames.slice(0, 10)" :key="name" class="text-break">{{ name }}</li>
            <li v-if="deleteNames.length > 10">and {{ deleteNames.length - 10 }} more</li>
        </ul>
    </BModal>

    <BModal :model-value="noteId != null" centered
            :title="`Note on ${noteAttachment?.filename ?? ''}`"
            ok-title="Save" cancel-title="Cancel"
            @update:model-value="value => { if (!value) noteId = null; }"
            @ok="saveNote">
        <BFormTextarea v-model="noteText" rows="4" max-rows="12"
                       placeholder="What is this file, and where does it come from?"/>
    </BModal>
</template>

<style scoped>
.attachments-table {
    table-layout: fixed;
    /* The fixed columns take 18.5rem; leave the name at least 10rem */
    min-width: 28.5rem;
}

.attachments-table th {
    font-weight: 500;
    border-bottom-width: 1px;
}

.attachments-check {
    width: 2.5rem;
}

.attachments-size {
    width: 6.5rem;
}

.attachments-date {
    width: 11rem;
}

.attachments-actions {
    width: 9.5rem;
}

.attachments-name {
    overflow: hidden;
}

.attachments-note {
    margin-left: 1.75rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.attachments-sort {
    background: none;
    border: 0;
    padding: 0;
    color: inherit;
    font: inherit;
}

.attachments-progress {
    height: 0.35rem;
}

.attachments-empty {
    border: 2px dashed var(--bs-border-color);
}

.attachments-drop-overlay {
    position: absolute;
    inset: 0;
    z-index: 5;
    min-height: 8rem;
    border: 2px dashed var(--bs-primary);
    background: rgba(var(--bs-primary-rgb), 0.08);
    color: var(--bs-primary);
    pointer-events: none;
}
</style>
