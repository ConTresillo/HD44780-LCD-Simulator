export type Stage = 'input' | 'output';

export interface Finding {
  guard: string;
  /** For the admin log. */
  reason: string;
  /** For the person who asked. */
  message: string;
}

/** One check on text going into or out of the model. Return null to let it through. */
export interface Guard {
  readonly name: string;
  readonly stages: readonly Stage[];
  inspect(text: string, stage: Stage): Promise<Finding | null>;
}

/** Runs guards in order, cheapest first, and stops at the first finding. */
export class GuardPipeline {
  constructor(private readonly guards: readonly Guard[]) {}

  async inspect(text: string, stage: Stage): Promise<Finding | null> {
    for (const guard of this.guards) {
      if (!guard.stages.includes(stage)) continue;
      const finding = await guard.inspect(text, stage);
      if (finding) return finding;
    }
    return null;
  }
}

/** Folds look-alike letters and removes characters that hide text from people but not from models. */
export function normalise(text: string): string {
  return text.normalize('NFKC')
    .replace(/[\p{Cf}\p{Co}\p{Cn}]/gu, '')
    .replace(/[^\P{Cc}\n\t]/gu, '')
    .replace(/[ \t]+/g, ' ')
    .trim();
}
