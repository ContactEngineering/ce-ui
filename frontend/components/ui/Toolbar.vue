<script setup lang="ts">
/**
 * The toolbar of a tab body, a card or a page: one row at the top of the
 * surface it acts on, closed by a hairline. It has no frame of its own.
 *
 * What the toolbar is about goes into the `start` slot, on the left: a
 * selection, a filter, the title of a card. The actions go into the default
 * slot, on the right, the main one last. A toolbar with nothing in `start`
 * keeps its actions on the right.
 *
 * Everything in a toolbar is small (`size="sm"`). Which button variant an
 * action gets is laid down in docs/ui-design.md, "Buttons".
 */
</script>

<template>
    <div class="toolbar d-flex flex-wrap align-items-center gap-2 pb-2 mb-3 border-bottom"
         role="toolbar">
        <div v-if="$slots.start" class="d-flex flex-wrap align-items-center gap-2">
            <slot name="start"></slot>
        </div>
        <div class="d-flex flex-wrap align-items-center gap-2 ms-auto">
            <slot></slot>
        </div>
    </div>
</template>
