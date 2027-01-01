<script setup lang="ts">
/* Chooses the optional columns of the measurement table, grouped as on the
   measurement page. */

import {BDropdown} from "bootstrap-vue-next";

import {COLUMN_GROUPS, MEASUREMENT_COLUMNS} from "@/utils/measurementColumns";

const shown = defineModel<string[]>({required: true});

function toggle(key: string, on: boolean) {
    // Keep the order of the definitions, whatever the order of clicks
    const keys = new Set(shown.value);
    on ? keys.add(key) : keys.delete(key);
    shown.value = MEASUREMENT_COLUMNS.map(column => column.key).filter(k => keys.has(k));
}

</script>

<template>
    <BDropdown size="sm" variant="outline-secondary" end auto-close="outside"
               :text="shown.length > 0 ? `Columns (${shown.length})` : 'Columns'">
        <div class="column-picker px-3 py-1">
            <p class="small text-body-secondary mb-2">
                Show more fields of the measurements. Fields you may change can be edited in the table.
            </p>
            <div v-for="group in COLUMN_GROUPS" :key="group" class="mb-2">
                <div class="small fw-semibold mb-1">{{ group }}</div>
                <div v-for="column in MEASUREMENT_COLUMNS.filter(c => c.group === group)"
                     :key="column.key"
                     class="form-check">
                    <input :id="`column-${column.key}`"
                           class="form-check-input"
                           type="checkbox"
                           :checked="shown.includes(column.key)"
                           @change="event => toggle(column.key, (event.target as HTMLInputElement).checked)">
                    <label class="form-check-label small" :for="`column-${column.key}`">
                        {{ column.label }}
                    </label>
                </div>
            </div>
            <button v-if="shown.length > 0" type="button" class="btn btn-link btn-sm p-0"
                    @click="shown = []">
                Hide all
            </button>
        </div>
    </BDropdown>
</template>

<style scoped>
.column-picker {
    min-width: 16rem;
}
</style>
