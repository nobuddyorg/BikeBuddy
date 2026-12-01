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
    submit(): Promise<void>;
    close(): Promise<void>;
  };
  /** Raw locators. */
  locators: {
    name: Locator;
    description: Locator;
    file: Locator;
    dropzoneFilename: Locator;
    /** One row per file of a batch, each with its own status. */
    batchRows: Locator;
    error: Locator;
    buttons: {
      submit: Locator;
      close: Locator;
    };
  };
}

export function initUploadModal(page: Page): UploadModal {
  const root = page.locator('#upload-modal');
  const locators = {
    name: page.locator('#upload-name'),
    description: page.locator('#upload-description'),
    file: page.locator('#upload-file'),
    dropzoneFilename: page.locator('#dropzone-filename'),
    batchRows: page.locator('#upload-batch').getByTestId('upload-batch-row'),
    error: page.locator('#upload-error'),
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
    submit: async () => locators.buttons.submit.click(),
    close: async () => locators.buttons.close.click(),
  };
  return Object.assign(() => root, { locators, do: interactions });
}
