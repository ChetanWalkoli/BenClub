import type { RoadmapData, TaskPriority } from '../types/ai.types';
import styles from '../styles/AIAssistant.module.scss';

interface AIRoadmapPreviewProps {
  data: RoadmapData;
}

function priorityClass(priority: TaskPriority): string {
  if (priority === 'high') return styles.priorityHigh;
  if (priority === 'medium') return styles.priorityMedium;
  return styles.priorityLow;
}

export function AIRoadmapPreview({ data }: AIRoadmapPreviewProps) {
  return (
    <>
      <div className={styles.sectionBlock}>
        <h4 className={styles.sectionHeading}>Phases ({data.phases.length})</h4>
        {data.phases.map((phase) => (
          <section key={phase.id} className={styles.phaseCard}>
            <div className={styles.phaseHeader}>
              <h5 className={styles.phaseTitle}>{phase.title}</h5>
              <p className={styles.phaseDesc}>{phase.description}</p>
            </div>

            <div className={styles.taskList}>
              {phase.tasks.map((task) => (
                <article key={task.id} className={styles.taskRow}>
                  <div className={styles.itemCardTop}>
                    <span className={styles.itemCardTitle}>{task.title}</span>
                    <span className={`${styles.monoTag} ${priorityClass(task.priority)}`}>
                      {task.priority}
                    </span>
                  </div>
                  <p className={styles.itemCardDesc}>{task.description}</p>
                  <div className={styles.itemMetaRow}>
                    <span className={styles.monoTag}>#{task.suggestedOrder}</span>
                    <span className={styles.monoTag}>{task.grounded}</span>
                    {task.dependencies.length > 0 && (
                      <span className={styles.monoTag}>
                        deps: {task.dependencies.join(', ')}
                      </span>
                    )}
                    {task.sourceNodeIds.length > 0 && (
                      <span className={styles.monoTag}>
                        src: {task.sourceNodeIds.length}{' '}
                        {task.sourceNodeIds.length === 1 ? 'node' : 'nodes'}
                      </span>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </section>
        ))}
      </div>

      {data.assumptions.length > 0 && (
        <div className={styles.sectionBlock}>
          <h4 className={styles.sectionHeading}>Assumptions</h4>
          <ul className={styles.bulletList}>
            {data.assumptions.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
