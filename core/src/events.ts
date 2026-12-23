/**
 * Reads a stream of server-sent events, however the network cuts it up. Give it
 * text as it arrives; it returns the data of each event that is complete.
 * Comments, which servers send to keep a connection open, are skipped.
 */
export class EventReader {
  private rest = '';

  push(text: string): string[] {
    const lines = (this.rest + text).split(/\r?\n/);
    this.rest = lines.pop()!;
    return lines.filter((line) => line.startsWith('data:')).map((line) => line.slice(5).trim());
  }
}
