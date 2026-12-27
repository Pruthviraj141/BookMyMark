import { env } from '../config/env.js';
import { GroqClassifierService, type ClassificationContext } from '../services/groq-classifier.service.js';
import type { AiClassificationResult } from '../types/index.js';

export class GroqProvider {
  static classify(input: ClassificationContext): Promise<AiClassificationResult> {
    return GroqClassifierService.classify(input, env.GROQ_API_KEY, env.GROQ_MODEL);
  }
}
