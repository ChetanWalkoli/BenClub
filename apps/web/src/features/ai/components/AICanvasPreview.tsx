import type { CanvasProposalPayload, ProposedCanvasNode } from '../types/ai.types';
import styles from '../styles/AIAssistant.module.scss';

interface AICanvasPreviewProps {
  proposal: CanvasProposalPayload;
}

function summarizeNode(node: ProposedCanvasNode): { heading: string; detail?: string } {
  switch (node.type) {
    case 'sticky': {
      const data = node.data as { content: string; tone: string };
      return { heading: data.content, detail: `Sticky note · ${data.tone}` };
    }
    case 'text': {
      const data = node.data as { content: string };
      return { heading: data.content, detail: 'Text block' };
    }
    case 'diagram': {
      const data = node.data as { title: string; description: string; tag?: string };
      return {
        heading: data.title,
        detail: data.description || (data.tag ? `Diagram · ${data.tag}` : 'Diagram node'),
      };
    }
    case 'shape': {
      const data = node.data as { shapeKind: string; label: string };
      return {
        heading: data.label || `Untitled ${data.shapeKind}`,
        detail: `Shape · ${data.shapeKind}`,
      };
    }
  }
}

export function AICanvasPreview({ proposal }: AICanvasPreviewProps) {
  const nodeLabelMap = new Map<string, string>();
  for (const node of proposal.nodes) {
    nodeLabelMap.set(node.id, summarizeNode(node).heading);
  }

  return (
    <>
      <div className={styles.sectionBlock}>
        <h4 className={styles.sectionHeading}>
          Proposed objects ({proposal.nodes.length})
        </h4>
        <div className={styles.cardList}>
          {proposal.nodes.map((node) => {
            const info = summarizeNode(node);
            return (
              <div key={node.id} className={styles.itemCard}>
                <div className={styles.itemCardTop}>
                  <span className={styles.itemCardTitle}>{info.heading}</span>
                  <span className={styles.monoTag}>{node.type}</span>
                </div>
                {info.detail && <p className={styles.itemCardDesc}>{info.detail}</p>}
              </div>
            );
          })}
        </div>
      </div>

      {proposal.edges.length > 0 && (
        <div className={styles.sectionBlock}>
          <h4 className={styles.sectionHeading}>
            Proposed connectors ({proposal.edges.length})
          </h4>
          <div className={styles.cardList}>
            {proposal.edges.map((edge) => (
              <div key={edge.id} className={styles.itemCard}>
                <div className={styles.itemCardTitle}>
                  {nodeLabelMap.get(edge.source) ?? edge.source} →{' '}
                  {nodeLabelMap.get(edge.target) ?? edge.target}
                </div>
                {edge.label && <p className={styles.itemCardDesc}>{edge.label}</p>}
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
