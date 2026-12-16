import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { Button } from '../../../components/ui';
import { copyToClipboard } from '../utils/clipboard';
import styles from '../styles/Invitations.module.scss';

interface InviteLinkProps {
  url: string;
  expiresAt: string;
}

export function InviteLink({ url, expiresAt }: InviteLinkProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const ok = await copyToClipboard(url);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className={styles.linkCard} data-testid="generated-invite-link">
      <p className={styles.linkHeading}>Single-use editor invitation ready</p>
      <div className={styles.linkRow}>
        <input
          type="text"
          readOnly
          value={url}
          aria-label="Shareable invitation link"
          className={styles.linkInput}
          onFocus={(e) => e.currentTarget.select()}
        />
        <Button
          variant="primary"
          size="sm"
          icon={copied ? <Check size={14} strokeWidth={1.5} /> : <Copy size={14} strokeWidth={1.5} />}
          onClick={() => void handleCopy()}
        >
          {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
      <p className={styles.linkHint}>
        Save or share this link now — for security, the raw token is never stored or displayed again. Expires{' '}
        {new Date(expiresAt).toLocaleString()}.
      </p>
    </div>
  );
}
