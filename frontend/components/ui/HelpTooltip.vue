<script setup lang="ts">
/**
 * An icon that reveals a short text on hover or focus, with an optional
 * "learn more" link (e.g. to a section of the reference paper).
 *
 * Every explanation in the app is one of these: what a tab, a field or a
 * value means, how something works. With `important`, the icon is an amber
 * exclamation mark instead of a grey "i", for a note on a value that the user
 * should not overlook, such as why a badge is red. What must not be missed at
 * all is not hidden behind an icon but shown as a `Notice` (docs/ui-design.md,
 * "Information and notices").
 */

import { BPopover } from "bootstrap-vue-next";

/* Classes and other attributes given to a HelpTooltip belong to its icon. Left
   to Vue they would land on the root, the popover itself, where a class such
   as `d-inline-block` beats the `display: none` of the closed popover: it then
   stays in the page, invisible, and catches the clicks meant for whatever is
   underneath. */
defineOptions({ inheritAttrs: false });

defineProps({
    // Explanatory text shown in the popover body.
    text: { type: String, default: "" },
    // Optional bold heading for the popover.
    title: { type: String, default: null },
    // Optional URL rendered as a link at the bottom of the popover.
    linkUrl: { type: String, default: null },
    // Label for the optional link.
    linkText: { type: String, default: "Learn more" },
    // Popover placement relative to the icon.
    placement: { type: String, default: "top" },
    // Accessible label for the trigger.
    label: { type: String, default: "More information" },
    // An amber exclamation mark instead of the grey "i"
    important: { type: Boolean, default: false }
});
</script>

<template>
    <BPopover :placement="placement" :title="title" hover focus>
        <template #target>
            <span v-bind="$attrs"
                  class="help-tooltip"
                  :class="important ? 'help-tooltip-important' : 'text-secondary'"
                  role="button"
                  tabindex="0"
                  :aria-label="label">
                <i :class="important ? 'fa-solid fa-circle-exclamation' : 'fa-solid fa-circle-info'"
                   aria-hidden="true"></i>
            </span>
        </template>
        <div v-if="text">{{ text }}</div>
        <slot></slot>
        <a v-if="linkUrl"
           :href="linkUrl"
           target="_blank"
           rel="noopener"
           class="d-inline-block mt-2">
            {{ linkText }}
            <i class="fa-solid fa-arrow-up-right-from-square ms-1 small"></i>
        </a>
    </BPopover>
</template>

<style scoped>
.help-tooltip {
    cursor: help;
}

.help-tooltip-important {
    /* The amber itself is too light on white (about 2:1) for a meaningful icon */
    color: var(--bs-warning-text-emphasis);
}

/* On a coloured badge the icon takes the badge's text colour */
/* The whole selector goes inside `:global()`: with only `.badge` in it, the
   compiled rule is `.badge { … }` and turns the text of every badge dark */
:global(.badge .help-tooltip) {
    color: inherit !important;
}
</style>
