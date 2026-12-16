import type { AIOperationResult, TaskPriority } from '../types/ai.types';
import { AICanvasPreview } from './AICanvasPreview';
import { AIRoadmapPreview } from './AIRoadmapPreview';
import styles from '../styles/AIAssistant.module.scss';

interface AIResponseCardProps {
  result: AIOperationResult;
}

function priorityClass(priority: TaskPriority): string {
  if (priority === 'high') return styles.priorityHigh;
  if (priority === 'medium') return styles.priorityMedium;
  return styles.priorityLow;
}

function getHeaderContent(result: AIOperationResult): { title: string; overview: string } {
  switch (result.operation) {
    case 'summarize':
      return { title: result.data.title, overview: result.data.overview };
    case 'roadmap':
      return { title: result.data.title, overview: result.data.overview };
    case 'explain-diagram':
      return { title: 'Diagram explanation', overview: result.data.overview };
    case 'generate-canvas':
      return { title: result.data.title, overview: result.data.summary };
    case 'extract-tasks':
      return { title: 'Extracted implementation tasks', overview: result.data.overview };
  }
}

export function AIResponseCard({ result }: AIResponseCardProps) {
  const header = getHeaderContent(result);

  return (
    <>
      <div className={styles.resultHeader}>
        <h3 className={styles.resultTitle}>{header.title}</h3>
        <p className={styles.resultOverview}>{header.overview}</p>
        <div className={styles.metaRow}>
          <span className={styles.metaPill}>{result.model}</span>
          <span className={styles.metaPill}>
            {result.meta.nodeCount} {result.meta.nodeCount === 1 ? 'node' : 'nodes'}
          </span>
          <span className={styles.metaPill}>{result.canvasRevision}</span>
        </div>
      </div>

      {result.operation === 'summarize' && (
        <>
          {result.data.mainThemes.length > 0 && (
            <div className={styles.sectionBlock}>
              <h4 className={styles.sectionHeading}>Key themes</h4>
              <ul className={styles.bulletList}>
                {result.data.mainThemes.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          {result.data.importantIdeas.length > 0 && (
            <div className={styles.sectionBlock}>
              <h4 className={styles.sectionHeading}>Important ideas</h4>
              <ul className={styles.bulletList}>
                {result.data.importantIdeas.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          {result.data.decisions.length > 0 && (
            <div className={styles.sectionBlock}>
              <h4 className={styles.sectionHeading}>Decisions</h4>
              <ul className={styles.bulletList}>
                {result.data.decisions.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          {result.data.unresolvedQuestions.length > 0 && (
            <div className={styles.sectionBlock}>
              <h4 className={styles.sectionHeading}>Open questions</h4>
              <ul className={styles.bulletList}>
                {result.data.unresolvedQuestions.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          {result.data.keyRelationships.length > 0 && (
            <div className={styles.sectionBlock}>
              <h4 className={styles.sectionHeading}>Relationships</h4>
              <div className={styles.cardList}>
                {result.data.keyRelationships.map((rel, idx) => (
                  <div key={idx} className={styles.itemCard}>
                    <div className={styles.itemMetaRow}>
                      <span className={styles.monoTag}>{rel.fromNodeId}</span>
                      <span className={styles.monoTag}>{rel.toNodeId}</span>
                    </div>
                    <p className={styles.itemCardDesc}>{rel.summary}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {result.operation === 'roadmap' && <AIRoadmapPreview data={result.data} />}

      {result.operation === 'explain-diagram' && (
        <>
          {result.data.nodeExplanations.length > 0 && (
            <div className={styles.sectionBlock}>
              <h4 className={styles.sectionHeading}>Components</h4>
              <div className={styles.cardList}>
                {result.data.nodeExplanations.map((item) => (
                  <div key={item.nodeId} className={styles.itemCard}>
                    <div className={styles.itemCardTop}>
                      <span className={styles.itemCardTitle}>{item.role}</span>
                      <span className={styles.monoTag}>{item.nodeId}</span>
                    </div>
                    <p className={styles.itemCardDesc}>{item.explanation}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {result.data.executionFlow.length > 0 && (
            <div className={styles.sectionBlock}>
              <h4 className={styles.sectionHeading}>Execution flow</h4>
              <ul className={styles.bulletList}>
                {result.data.executionFlow.map((step, idx) => (
                  <li key={idx}>{step}</li>
                ))}
              </ul>
            </div>
          )}

          {result.data.dependencies.length > 0 && (
            <div className={styles.sectionBlock}>
              <h4 className={styles.sectionHeading}>Dependencies</h4>
              <ul className={styles.bulletList}>
                {result.data.dependencies.map((dep, idx) => (
                  <li key={idx}>{dep}</li>
                ))}
              </ul>
            </div>
          )}

          {result.data.designConcerns.length > 0 && (
            <div className={styles.sectionBlock}>
              <h4 className={styles.sectionHeading}>Design concerns</h4>
              <ul className={styles.bulletList}>
                {result.data.designConcerns.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          {result.data.assumptionsAndAmbiguities.length > 0 && (
            <div className={styles.sectionBlock}>
              <h4 className={styles.sectionHeading}>Ambiguities & assumptions</h4>
              <ul className={styles.bulletList}>
                {result.data.assumptionsAndAmbiguities.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}

      {result.operation === 'generate-canvas' && <AICanvasPreview proposal={result.data} />}

      {result.operation === 'extract-tasks' && (
        <>
          <div className={styles.sectionBlock}>
            <h4 className={styles.sectionHeading}>Tasks ({result.data.tasks.length})</h4>
            <div className={styles.cardList}>
              {result.data.tasks.map((task) => (
                <article key={task.id} className={styles.itemCard}>
                  <div className={styles.itemCardTop}>
                    <span className={styles.itemCardTitle}>{task.title}</span>
                    <span className={`${styles.monoTag} ${priorityClass(task.priority)}`}>
                      {task.priority}
                    </span>
                  </div>
                  <p className={styles.itemCardDesc}>{task.description}</p>
                  <div className={styles.itemMetaRow}>
                    <span className={styles.monoTag}>#{task.suggestedSequence}</span>
                    <span className={styles.monoTag}>{task.status}</span>
                    {task.dependencies.length > 0 && (
                      <span className={styles.monoTag}>
                        deps: {task.dependencies.join(', ')}
                      </span>
                    )}
                    {task.sourceNodeIds.length > 0 && (
                      <span className={styles.monoTag}>
                        src: {task.sourceNodeIds.join(', ')}
                      </span>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </div>

          {result.data.incompleteIdeas.length > 0 && (
            <div className={styles.sectionBlock}>
              <h4 className={styles.sectionHeading}>Incomplete ideas</h4>
              <ul className={styles.bulletList}>
                {result.data.incompleteIdeas.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          {result.data.possibleDuplicates.length > 0 && (
            <div className={styles.sectionBlock}>
              <h4 className={styles.sectionHeading}>Possible duplicates</h4>
              <ul className={styles.bulletList}>
                {result.data.possibleDuplicates.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          {result.data.unclearRequirements.length > 0 && (
            <div className={styles.sectionBlock}>
              <h4 className={styles.sectionHeading}>Unclear requirements</h4>
              <ul className={styles.bulletList}>
                {result.data.unclearRequirements.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </>
  );
}
