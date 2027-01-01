/**
 * Choices of the queue filter on the task dashboard: all queues, then those
 * the server says tasks run on.
 *
 * The selected queue stays a choice also while the server's answer is missing:
 * the list is still filtered by it, and a select without it would show blank.
 */
export function queueFilterChoices(
    queues: string[] | null | undefined, selected: string
): { text: string, value: string }[] {
    const names = new Set<string>(queues ?? []);
    if (selected !== "") {
        names.add(selected);
    }
    return [
        {text: "All queues", value: ""},
        ...[...names].sort().map(name => ({text: name, value: name}))
    ];
}
