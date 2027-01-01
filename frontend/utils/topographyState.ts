/* Which card a measurement on the dataset page shows, and whether it polls.

   A measurement that has just been created carries the local `File` the user
   picked (`file`, set by the dataset page) next to the server's
   `datafile.upload_instructions`. The upload card uploads that file and, once
   done, drops both. From then on the card polls the measurement until its
   processing has ended.

   The server may still report `upload_instructions` in responses after the
   upload, until it has confirmed the upload. Those responses never carry a
   local file, so the decision rests on the file: without one there is nothing
   to upload, and the card keeps polling. */

const RUNNING_TASK_STATES = ["no", "pe", "st"];

/* True if this card has a file of its own to upload. */
export function hasFileToUpload(topography: any): boolean {
    return topography != null
        && topography.file != null
        && topography.datafile?.upload_instructions != null;
}

/* True if the card should fetch the measurement again to follow its
   processing. */
export function needsStateCheck(topography: any): boolean {
    return topography != null
        && !hasFileToUpload(topography)
        && RUNNING_TASK_STATES.includes(topography.task_state);
}

/* True if the measurement is shown as a tile in the grid view of the dataset
   page: it has been processed. One that is uploading, being processed or has
   failed keeps its card, which uploads it, follows its processing or offers
   what to do about the failure. */
export function showsAsTile(topography: any): boolean {
    return topography != null
        && !hasFileToUpload(topography)
        && topography.task_state === "su";
}
