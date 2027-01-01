<script setup lang="ts">
/**
 * Something the user must not miss, shown where it applies: that a dataset can
 * no longer be changed, that authors were taken over from an earlier version,
 * that a step cannot be undone. Nothing has gone wrong; an error is a red
 * alert with a warning triangle instead.
 *
 * Explanations are not notices: they hide behind a `HelpTooltip`
 * (docs/ui-design.md, "Information and notices").
 */
</script>

<template>
    <div class="alert alert-warning d-flex align-items-start gap-2" role="note">
        <i class="fa-solid fa-circle-exclamation mt-1" aria-hidden="true"></i>
        <div class="flex-grow-1">
            <slot></slot>
        </div>
    </div>
</template>
