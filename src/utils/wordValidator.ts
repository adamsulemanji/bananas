// Word lookup backed by /words.txt (~170k words), loaded once per page.
class WordValidator {
  private words: Set<string> | null = null;
  private loading: Promise<void> | null = null;

  get isReady(): boolean {
    return this.words !== null;
  }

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
    const words = (await response.text()).toUpperCase().split(/\s+/).filter(Boolean);
    if (words.length === 0) throw new Error('words.txt is empty');
    this.words = new Set(words);
  }

  isValidWord(word: string): boolean {
    return word.length >= 2 && (this.words?.has(word.toUpperCase()) ?? false);
  }
}

export const wordValidator = new WordValidator();
