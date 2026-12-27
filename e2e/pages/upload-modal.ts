import { Locator, Page } from '@playwright/test';

type FileInput = string | { name: string; mimeType: string; buffer: Buffer };

interface UploadModal {
  /** Points to self (the modal dialog). */
  (): Locator;
  /** High-level interactions. */
  do: {
    /** Clicks the dimmed area beside the dialog. */
    clickBackdrop(): Promise<void>;
    setName(name: string): Promise<void>;
    setDescription(description: string): Promise<void>;
    pickFile(file: FileInput): Promise<void>;
    /** Several files at once: a batch, one tour per file. */
    pickFiles(files: Exclude<FileInput, string>[]): Promise<void>;
    /** Drops one GPX file onto the dialog's drop area. */
    dropGpx(name: string): Promise<void>;
    submit(): Promise<void>;
    close(): Promise<void>;
  };
  /** Raw locators. */
  locators: {
    /** Says that the ride replaces its plan, when it is uploaded for one. */
    planHint: Locator;
    name: Locator;
    description: Locator;
    file: Locator;
    /** The area that opens the file picker or takes a dropped file. */
    dropzone: Locator;
    /** One row per chosen file; in a batch each has its own status. */
    batchRows: Locator;
    /** One per row: takes its file out again, before the upload. */
    removeFile: Locator;
    error: Locator;
    /** Offered once the space is used up: the instructions for a copy of one's own. */
    hostingLink: Locator;
    /** How far the upload of a single file is. */
    progress: Locator;
    buttons: {
      submit: Locator;
      close: Locator;
    };
  };
}

/** Lets go of a GPX file of this name over an element. */
export async function dropGpxOn(target: Locator, name: string) {
  const dataTransfer = await target.evaluateHandle((_element, fileName) => {
    const dropped = new DataTransfer();
    dropped.items.add(new File(['<gpx></gpx>'], fileName));
    return dropped;
  }, name);
  await target.dispatchEvent('dragover', { dataTransfer });
  await target.dispatchEvent('drop', { dataTransfer });
}

export function initUploadModal(page: Page): UploadModal {
  const root = page.locator('#upload-modal');
  const locators = {
    planHint: page.locator('#upload-plan-hint'),
    name: page.locator('#upload-name'),
    description: page.locator('#upload-description'),
    file: page.locator('#upload-file'),
    dropzone: page.locator('#dropzone'),
    batchRows: page.locator('#upload-batch').getByTestId('upload-batch-row'),
    removeFile: page.locator('#upload-batch').getByTestId('upload-remove-file'),
    error: page.locator('#upload-error'),
    hostingLink: page.locator('#link-hosting-upload'),
    progress: page.locator('#upload-progress'),
    buttons: {
      submit: page.locator('#btn-submit-upload'),
      close: page.locator('#btn-close-upload'),
    },
  };
  const interactions = {
    clickBackdrop: async () => root.click({ position: { x: 5, y: 5 } }),
    setName: async (name: string) => locators.name.fill(name),
    setDescription: async (description: string) => locators.description.fill(description),
    pickFile: async (file: FileInput) => locators.file.setInputFiles(file),
    pickFiles: async (files: Exclude<FileInput, string>[]) => locators.file.setInputFiles(files),
    dropGpx: async (name: string) => dropGpxOn(locators.dropzone, name),
    submit: async () => locators.buttons.submit.click(),
    close: async () => locators.buttons.close.click(),
  };
  return Object.assign(() => root, { locators, do: interactions });
}
