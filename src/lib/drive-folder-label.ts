/** What Settings › Uploads shows for the chosen Drive folder (2026-11-30).
 *  No imports: unit-tested.
 *
 *  The name the picker gave is stored with the id (`googleDriveFolderName`).
 *  The lookup by id (`gdrive:folderName`) still runs to catch a rename in
 *  Drive, but under the `drive.file` scope it can answer HTTP 404, which
 *  showed the id. So: the looked-up name when there is one, else the stored
 *  name, else the id (a folder picked before names were kept). */
export function driveFolderLabel(id: string, stored: string, looked: string | null | undefined): string {
  return looked || stored || id
}
