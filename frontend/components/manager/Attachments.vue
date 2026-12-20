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

// The folder, as the API lists it: `{filename: manifest}`
const attachments = ref<Record<string, Attachment>>({});
const loading = ref(true);

// Uploads in flight, by a key of their own
const uploads = ref<Record<string, { filename: string, progress: number }>>({});

const query = ref("");
const sortKey = ref<AttachmentSortKey>("name");
const ascending = ref(true);
const selected = ref<Set<string>>(new Set());

const renaming = ref<string | null>(null);
const newName = ref("");
const renameInput = ref(null);

// Dialogs hold on to attachments by ID, which survives a rename
const noteId = ref<number | null>(null);
const noteText = ref("");

const deleteIds = ref<number[]>([]);
const deleteModal = ref(false);

const dragDepth = ref(0);
const fileInput = ref<HTMLInputElement | null>(null);

// Names of the people who uploaded files, by the URL of the user
const userNames = ref<Record<string, string>>({});

const isEditable = computed(() => ['edit', 'full'].includes(props.permission));

const list = computed(() => Object.values(attachments.value));
// An upload claims its name as soon as it starts
const takenNames = computed(() => new Set([
    ...Object.keys(attachments.value),
    ...Object.values(uploads.value).map(upload => upload.filename),
]));
const visible = computed(() =>
    sortAttachments(filterAttachments(list.value, query.value), sortKey.value, ascending.value));
const allVisibleSelected = computed(() =>
    visible.value.length > 0 && visible.value.every(a => selected.value.has(a.filename)));
const renameProblem = computed(() =>
    renaming.value == null ? null : filenameProblem(newName.value, takenNames.value, renaming.value));
const isUploading = computed(() => Object.keys(uploads.value).length > 0);
const noteAttachment = computed(() => noteId.value == null ? null : byId(noteId.value));
const deleteNames = computed(() =>
    deleteIds.value.map(id => byId(id)?.filename).filter(name => name != null));

onMounted(refreshAttachments);
watch(() => props.attachmentsUrl, refreshAttachments);

function showError(title: string, error: any) {
    const detail = error?.response?.data;
    const body = typeof detail === "object" && detail != null
        ? Object.values(detail).flat().join(" ")
        : error?.message;
    toast.create({title, body, variant: "danger"})?.show();
    console.error(error);
}

function setAttachments(folder: Record<string, Attachment>) {
    attachments.value = folder;
    attachmentCount.value = Object.keys(folder).length;
    // Forget the selection of files that are gone
    selected.value = new Set([...selected.value].filter(name => name in folder));
    fetchUserNames();
}

function byId(id: number): Attachment | null {
    return list.value.find(a => a.id === id) ?? null;
}

/**
 * Put a manifest the server returned in place of the attachment with its ID,
 * under its (possibly new) name. A response for an attachment that is gone in
 * the meantime is dropped, so it cannot bring the file back.
 */
function applyManifest(manifest: Attachment) {
    const current = byId(manifest.id);
    if (current == null) {
        return;
    }
    const folder = {...attachments.value};
    delete folder[current.filename];
    folder[manifest.filename] = manifest;
    if (current.filename !== manifest.filename && selected.value.has(current.filename)) {
        const next = new Set(selected.value);
        next.delete(current.filename);
        next.add(manifest.filename);
        selected.value = next;
    }
    setAttachments(folder);
}

function removeById(id: number) {
    const current = byId(id);
    if (current == null) {
        return;
    }
    const folder = {...attachments.value};
    delete folder[current.filename];
    setAttachments(folder);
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

function refreshAttachments() {
    if (props.attachmentsUrl == null) {
        return;
    }
    loading.value = true;
    axios.get(props.attachmentsUrl).then(response => {
        setAttachments(response.data);
    }).catch(error => {
        showError("Error while listing attachments", error);
    }).finally(() => {
        loading.value = false;
    });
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
    return ascending.value ? "fa-sort-up" : "fa-sort-down";
}

function toggleSelected(filename: string, value: boolean) {
    const next = new Set(selected.value);
    value ? next.add(filename) : next.delete(filename);
    selected.value = next;
}

function toggleAll(value: boolean) {
    selected.value = value ? new Set(visible.value.map(a => a.filename)) : new Set();
}

//
// Upload
//

function chooseFiles() {
    fileInput.value?.click();
}

function onFilesChosen(event: Event) {
    const input = event.target as HTMLInputElement;
    uploadFiles([...(input.files ?? [])]);
    // Choosing the same file again should upload it again
    input.value = "";
}

function onDragEnter(event: DragEvent) {
    if (isEditable.value && event.dataTransfer?.types.includes("Files")) {
        dragDepth.value++;
    }
}

function onDragLeave() {
    dragDepth.value = Math.max(0, dragDepth.value - 1);
}

function onDrop(event: DragEvent) {
    dragDepth.value = 0;
    if (isEditable.value) {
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
        const response = await axios.get(manifest.url);
        attachments.value[response.data.filename] = response.data;
        attachmentCount.value = Object.keys(attachments.value).length;
        fetchUserNames();
    } catch (error) {
        if (stored) {
            // The file arrived; only reading it back failed. Keep it, and let
            // the listing confirm it.
            showError(`Error while reading back "${filename}"`, error);
            refreshAttachments();
        } else {
            showError(`Error while uploading "${filename}"`, error);
            if (manifest != null) {
                // Leave no file behind that never arrived
                axios.delete(manifest.url).catch(() => {});
            }
        }
    } finally {
        delete uploads.value[key];
    }
}

//
// Download
//

const downloading = ref<Set<string>>(new Set());

async function download(attachment: Attachment) {
    // Storage keeps a file under the name it was uploaded with; fetching it
    // here saves it under its current name. A bare `fetch`, since the file may
    // live in an object store that does not want this site's credentials.
    downloading.value = new Set(downloading.value).add(attachment.filename);
    try {
        const response = await fetch(attachment.file);
        if (!response.ok) {
            throw new Error(`${response.status} ${response.statusText}`);
        }
        triggerBlobDownload(attachment.filename, await response.blob());
    } catch (error) {
        // Storage that does not allow this origin can still be opened directly
        console.error(error);
        window.open(attachment.file, "_blank", "noopener");
    } finally {
        const next = new Set(downloading.value);
        next.delete(attachment.filename);
        downloading.value = next;
    }
}

//
// Rename
//

function startRename(attachment: Attachment) {
    renaming.value = attachment.filename;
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
    const oldName = renaming.value;
    if (oldName == null) {
        return;
    }
    const name = newName.value.trim();
    if (name === oldName) {
        renaming.value = null;
        return;
    }
    if (renameProblem.value != null) {
        return;
    }
    const id = attachments.value[oldName].id;
    renaming.value = null;
    mutate(id, attachment => axios.patch(attachment.url, {filename: name})).then(response => {
        if (response != null) {
            applyManifest(response.data);
        }
    }).catch(error => {
        showError("Error while renaming", error);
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

function askDelete(filenames: string[]) {
    deleteIds.value = filenames.map(name => attachments.value[name]?.id).filter(id => id != null);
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

        <!-- Toolbar -->
        <div class="d-flex flex-wrap align-items-center gap-2 mb-2">
            <BInputGroup size="sm" class="attachments-search">
                <BInputGroupText><i class="fa-solid fa-magnifying-glass"></i></BInputGroupText>
                <BFormInput v-model="query" type="search" placeholder="Search names and notes"
                            aria-label="Search attachments"/>
            </BInputGroup>
            <template v-if="isEditable && selected.size > 0">
                <span class="small text-body-secondary ms-2">{{ selected.size }} selected</span>
                <BButton size="sm" variant="outline-danger"
                         @click="askDelete([...selected])">
                    <i class="fa-solid fa-trash me-1"></i>Delete
                </BButton>
            </template>
            <BButton v-if="isEditable" size="sm" variant="primary" class="ms-auto"
                     @click="chooseFiles">
                <i class="fa-solid fa-upload me-1"></i>Upload files
            </BButton>
        </div>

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
                <i class="fa-regular fa-folder-open fs-1 mb-3 d-block"></i>
                <div class="mb-1">No attachments yet.</div>
                <div v-if="isEditable" class="small">
                    Drop files here or
                    <a href="#" @click.prevent="chooseFiles">choose files</a>
                    to attach spec sheets, images, reports or any other document.
                </div>
            </div>

            <table v-else class="table table-hover align-middle attachments-table mb-1">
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
                    :class="{ 'table-active': selected.has(attachment.filename) }">
                    <td v-if="isEditable" class="attachments-check">
                        <BFormCheckbox :model-value="selected.has(attachment.filename)"
                                       :aria-label="`Select ${attachment.filename}`"
                                       @update:model-value="value => toggleSelected(attachment.filename, value)"/>
                    </td>
                    <td class="attachments-name">
                        <div class="d-flex align-items-center">
                            <i class="fa-regular fa-fw me-2 text-body-secondary"
                               :class="fileIcon(attachment.filename)"></i>
                            <template v-if="renaming === attachment.filename">
                                <div class="flex-grow-1">
                                    <BFormInput ref="renameInput" v-model="newName" size="sm"
                                                :state="renameProblem == null ? null : false"
                                                aria-label="New name"
                                                @keydown.enter.prevent="finishRename"
                                                @keydown.esc.prevent="cancelRename"
                                                @blur="finishRename"/>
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
                        <div v-if="attachment.note && renaming !== attachment.filename"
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
                                 :disabled="downloading.has(attachment.filename)"
                                 @click="download(attachment)">
                            <i class="fa-solid"
                               :class="downloading.has(attachment.filename) ? 'fa-spinner fa-spin' : 'fa-download'"></i>
                        </BButton>
                        <template v-if="isEditable">
                            <BButton size="sm" variant="link" title="Rename"
                                     :aria-label="`Rename ${attachment.filename}`"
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
                                     @click="askDelete([attachment.filename])">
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
.attachments-search {
    max-width: 22rem;
}

.attachments-table {
    table-layout: fixed;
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
