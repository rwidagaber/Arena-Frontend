import { ChatMessageBlock } from '../../core/models/chat';

/** Turns a plain-text assistant/user reply into renderable blocks (headings,
 *  paragraphs, bullet/numbered lists) without a full markdown dependency. */
export function formatChatMessage(content: string): ChatMessageBlock[] {
  const lines = content
    .replace(/\r/g, '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  if (!lines.length) {
    return [{ type: 'paragraph', text: '' }];
  }

  const blocks: ChatMessageBlock[] = [];
  let pendingList: string[] = [];
  let pendingOrderedList: string[] = [];

  const flushLists = (): void => {
    if (pendingList.length) {
      blocks.push({ type: 'list', items: pendingList });
      pendingList = [];
    }

    if (pendingOrderedList.length) {
      blocks.push({ type: 'ordered-list', items: pendingOrderedList });
      pendingOrderedList = [];
    }
  };

  for (const line of lines) {
    const heading = line.match(/^#{1,3}\s+(.+)$/);
    const bullet = line.match(/^[-*\u2022]\s+(.+)$/);
    const numbered = line.match(/^\d+[.)]\s+(.+)$/);
    const label = line.match(/^([A-Z][A-Za-z\s]{2,28}):\s*(.*)$/);

    if (bullet) {
      pendingList.push(cleanChatMessageText(bullet[1]));
      continue;
    }

    if (numbered) {
      pendingOrderedList.push(cleanChatMessageText(numbered[1]));
      continue;
    }

    flushLists();

    if (heading) {
      blocks.push({ type: 'heading', text: cleanChatMessageText(heading[1]) });
    } else if (label) {
      blocks.push({ type: 'heading', text: cleanChatMessageText(label[1]) });

      if (label[2]) {
        blocks.push({ type: 'paragraph', text: cleanChatMessageText(label[2]) });
      }
    } else {
      blocks.push({ type: 'paragraph', text: cleanChatMessageText(line) });
    }
  }

  flushLists();
  return blocks;
}

function cleanChatMessageText(text: string): string {
  return text.replace(/\*\*/g, '').trim();
}
