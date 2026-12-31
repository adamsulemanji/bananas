// Word lookup in /words.txt (~170k sorted words), downloaded once per page.
//
// The file is searched as one long string instead of being split into a Set.
// That skips building 170k strings, which stalls slower phones at startup, and a
// lookup still only takes about twenty comparisons.
class WordValidator {
  private words: string | null = null;
  private loading: Promise<void> | null = null;

  // Concurrent callers share one download; a failed one can be retried.
  load(): Promise<void> {
    this.loading ??= this.fetchWords().catch((error) => {
      this.loading = null;
      throw error;
    });
    return this.loading;
  }

  private async fetchWords(): Promise<void> {
    const response = await fetch('/words.txt');
    if (!response.ok) throw new Error(`Failed to fetch words.txt: ${response.status}`);
    const text = await response.text();
    if (!text) throw new Error('words.txt is empty');
    this.words = text;
  }

  isValidWord(word: string): boolean {
    if (!this.words || word.length < 2) return false;
    const target = word.toLowerCase();
    let low = 0;
    let high = this.words.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      const start = mid === 0 ? 0 : this.words.lastIndexOf('\n', mid - 1) + 1;
      const newline = this.words.indexOf('\n', mid);
      const end = newline === -1 ? this.words.length : newline;
      const candidate = this.words.slice(start, end).trim();
      if (candidate === target) return true;
      if (candidate < target) low = end + 1;
      else high = start;
    }
    return false;
  }
}

export const wordValidator = new WordValidator();
