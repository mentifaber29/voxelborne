/* A question before something that cannot be taken back (ui1): `await ask({...})`
 * anywhere on the page, answered in the page's own dialog (ConfirmHost.svelte,
 * mounted once by the shell). The browser's confirm() names the address of the
 * page and nothing of what is about to happen; this says what, in the words of
 * the button that does it.
 */
export interface Question {
  /** What is about to happen, as a question: "Stop server 3?" */
  title: string;
  /** What that means: what is lost, what keeps running. */
  body?: string;
  /** The button that does it, in its own words: "Stop server". */
  confirm?: string;
  cancel?: string;
  /** The action destroys or stops something: the button says so by its colour. */
  danger?: boolean;
}

export interface OpenQuestion extends Question {
  settle: (yes: boolean) => void;
}

class Confirmer {
  open = $state.raw<OpenQuestion | null>(null);

  /** Resolves true when confirmed; false when cancelled, closed, or replaced by another question. */
  ask(question: Question): Promise<boolean> {
    this.open?.settle(false);
    return new Promise((resolve) => {
      const mine: OpenQuestion = {
        ...question,
        settle: (yes) => {
          if (this.open === mine) this.open = null;
          resolve(yes);
        },
      };
      this.open = mine;
    });
  }
}

export const confirmer = new Confirmer();

export const ask = (question: Question): Promise<boolean> => confirmer.ask(question);
