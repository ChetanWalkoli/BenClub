import { apiRequest } from '../../../lib/api-client';
import type {
  AIOperation,
  AIOperationResult,
} from '../types/ai.types';

export async function runAIOperation(
  workspaceId: string,
  operation: AIOperation,
  prompt: string,
  signal?: AbortSignal
): Promise<AIOperationResult> {
  const response = await apiRequest<AIOperationResult>(
    `/api/ai/workspaces/${encodeURIComponent(workspaceId)}/${operation}`,
    {
      method: 'POST',
      body: { prompt },
      signal,
    }
  );
  return response.data;
}
