import {describe, expect, it} from "vitest";

import {hasFileToUpload, needsStateCheck, showsAsTile} from "@/utils/topographyState";

const INSTRUCTIONS = {method: "POST", url: "https://store/upload", fields: {}};

function serverResponse(taskState: string, uploadInstructions: any = null) {
    return {
        url: "https://api/topography/1/",
        name: "measurement.di",
        task_state: taskState,
        datafile: {file: null, upload_instructions: uploadInstructions}
    };
}

/* What the upload card emits after a successful upload: the topography
   without the local file and without upload instructions. */
function afterUpload(topography: any) {
    const t = structuredClone(topography);
    delete t.file;
    delete t.datafile.upload_instructions;
    return t;
}

describe("hasFileToUpload", () => {
    it("is true for a new measurement with a local file", () => {
        const t = {...serverResponse("no", INSTRUCTIONS), file: new Blob(["x"])};
        expect(hasFileToUpload(t)).toBe(true);
    });

    it("is false for a server response that still has upload instructions", () => {
        expect(hasFileToUpload(serverResponse("no", INSTRUCTIONS))).toBe(false);
    });

    it("is false without a topography", () => {
        expect(hasFileToUpload(null)).toBe(false);
    });
});

describe("needsStateCheck", () => {
    it("does not poll while uploading", () => {
        const t = {...serverResponse("no", INSTRUCTIONS), file: new Blob(["x"])};
        expect(needsStateCheck(t)).toBe(false);
    });

    it.each(["no", "pe", "st"])("polls in state %s", (state) => {
        expect(needsStateCheck(serverResponse(state))).toBe(true);
    });

    it.each(["su", "fa"])("stops polling in state %s", (state) => {
        expect(needsStateCheck(serverResponse(state))).toBe(false);
    });

    it("keeps polling when a poll after the upload still has upload instructions", () => {
        // The sequence of objects the card sees: the new measurement, what
        // the upload card emits, then the responses of three polls. The first
        // poll comes before the server has confirmed the upload.
        const created = {...serverResponse("no", INSTRUCTIONS), file: new Blob(["x"])};
        const sequence = [
            created,
            afterUpload(created),
            serverResponse("no", INSTRUCTIONS),
            serverResponse("pe"),
            serverResponse("su")
        ];

        expect(sequence.map(hasFileToUpload)).toEqual([true, false, false, false, false]);
        expect(sequence.map(needsStateCheck)).toEqual([false, true, true, true, false]);
    });
});

describe("showsAsTile", () => {
    const uploading = {task_state: "no", file: {}, datafile: {upload_instructions: {}}};

    it("shows processed measurements as tiles", () => {
        expect(showsAsTile({task_state: "su"})).toBe(true);
    });

    it("keeps the card of one that is uploading, processing or failed", () => {
        expect(showsAsTile(uploading)).toBe(false);
        expect(showsAsTile({...uploading, task_state: "su"})).toBe(false);
        for (const state of ["no", "pe", "st", "fa"]) {
            expect(showsAsTile({task_state: state})).toBe(false);
        }
        expect(showsAsTile(null)).toBe(false);
    });
});
