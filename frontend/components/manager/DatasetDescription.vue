<script lang="ts">

import axios from "axios";

import {
    BAlert,
    BButton,
    BForm,
    BFormGroup,
    BFormInput,
    BFormSelect,
    BFormTags,
    BSpinner
} from "bootstrap-vue-next";

import TipTapEditor from "@/components/manager/TipTapEditor.vue";
import {useUnsavedChanges} from "@/composables/unsavedChanges";
import HelpTooltip from "@/components/ui/HelpTooltip.vue";
import Toolbar from "@/components/ui/Toolbar.vue";

export default {
    name: "surface-description",
    components: {
        BAlert,
        BButton,
        BForm,
        BFormGroup,
        BFormInput,
        BFormSelect,
        BFormTags,
        BSpinner,
        HelpTooltip,
        TipTapEditor,
        Toolbar
    },
    props: {
        category: String,
        description: String,
        name: String,
        permission: String,
        surfaceUrl: String,
        tags: Object
    },
    setup() {
        // Filled in once the component exists, see `created`
        const state = {editing: () => false};
        useUnsavedChanges(() => state.editing());
        return {unsavedState: state};
    },
    created() {
        this.unsavedState.editing = () => this._editing;
    },
    data() {
        return {
            _category: this.category,
            _description: this.description,
            _editing: false,
            _error: null,
            _name: this.name,
            _options: [
                { value: "exp", text: "Experimental data" },
                { value: "sim", text: "Simulated data" },
                { value: "dum", text: "Dummy data" }
            ],
            _savedDescription: this.description,
            _savedName: this.name,
            _saving: false,
            _tags: this.tags
        };
    },
    methods: {
        saveCard() {
            this._editing = false;
            this._saving = true;
            axios.patch(this.surfaceUrl, {
                name: this._name,
                description: this._description,
                category: this._category,
                tags: this._tags
            }).then(response => {
                this._error = null;
                this.$emit("surface-updated", response.data);
            }).catch(error => {
                this._error = error;
                this._name = this._savedName;
                this._description = this._saveDescription;
            }).finally(() => {
                this._saving = false;
            });
        }
    },
    computed: {
        isEditable() {
            return this.permission !== "view";
        }
    }
};
</script>

<template>
    <div>
        <Toolbar v-if="isEditable">
            <template v-if="_editing || _saving">
                <BButton v-if="_editing"
                         size="sm"
                         variant="outline-danger"
                         @click="_editing = false; _name = _savedName; _description = _savedDescription">
                    Discard
                </BButton>
                <BButton size="sm"
                         variant="primary"
                         :disabled="_saving"
                         @click="saveCard">
                    <b-spinner small v-if="_saving" class="me-1"></b-spinner>Save
                </BButton>
            </template>
            <BButton v-else
                     size="sm"
                     variant="outline-primary"
                     @click="_savedName = `${_name}`; _savedDescription = `${_description}`; _editing = true">
                <i class="fa-solid fa-pen me-1" aria-hidden="true"></i>Edit
            </BButton>
        </Toolbar>
        <BAlert :model-value="_error !== null"
                variant="danger">
            <i class="fa-solid fa-triangle-exclamation me-2"></i>{{ _error?.message }}
        </BAlert>
        <BForm>
                <BFormGroup id="input-group-name"
                            label-for="input-name">
                    <template #label>
                        Name
                        <HelpTooltip label="About the name"
                                     text="A short, descriptive name for this digital surface twin"/>
                    </template>
                    <BFormInput id="input-name"
                                v-model="_name"
                                placeholder="Please enter a name here"
                                :disabled="!_editing">
                    </BFormInput>
                </BFormGroup>
                <BFormGroup id="input-group-description"
                            label-for="input-description">
                    <template #label>
                        Description
                        <HelpTooltip label="About the description"
                                     text="Arbitrary descriptive text, ideally including information on specimen preparation, measurement conditions, etc."/>
                    </template>
                    <TipTapEditor id="input-description"
                                  v-model="_description"
                                  :disabled="!_editing"
                                  :framed="false" />
                </BFormGroup>
                <BFormGroup id="input-group-category"
                            label-for="input-category">
                    <template #label>
                        Category
                        <HelpTooltip label="About the category"
                                     text="Please indicate the category of the data contained in this digital surface twin."/>
                    </template>
                    <BForm-select id="input-category"
                                  v-model="_category"
                                  :options="_options"
                                  :disabled="!_editing">
                    </BForm-select>
                </BFormGroup>
                <BFormGroup id="input-group-tags"
                            label-for="input-tags">
                    <template #label>
                        Tags
                        <HelpTooltip label="About the tags"
                                     text="Attach arbitrary tags (labels) to this digital surface twin. Tags can be hierarchical (like a directory structure); separate hierarchies with a /, e.g. 'bear/foot/nail' may indicate a set of topography scans on the nail of a bear foot."/>
                    </template>
                    <BForm-tags id="input-tags"
                                v-model="_tags"
                                :disabled="!_editing">
                    </BForm-tags>
                </BFormGroup>
            </BForm>
    </div>
</template>
