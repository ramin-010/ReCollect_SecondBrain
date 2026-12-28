// How the conversation is drawn: his words in a tinted bubble at the right, Kaaga's in the serif
// with no bubble, and what Kaaga did as receipts he can take back.
import { Check, CircleAlert, Hand, Undo2 } from 'lucide-react-native';
import { View } from 'react-native';
import type { ChatTool } from '../api/types';
import { clockWords, dayWords } from '../logic/words';
import { Button, Skeleton, T } from '../parts/base';
import { Markdown } from '../parts/Markdown';
import { radius, space, useTheme } from '../theme';
import { chat, type Shown } from './store';

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

/** A tool's own sentence, without the ids it writes for agents. */
export function cleanResult(text: string): string {
  return text
    .split('\n')[0]!
    .replace(/^MCP error -?\d+:\s*/i, '')
    .replace(/^Input validation error:\s*(Invalid arguments for tool \w+:\s*)?/i, '')
    .replace(new RegExp(`:\\s*${UUID}(\\s*,\\s*${UUID})*\\.?`, 'gi'), '.')
    .replace(/\s*[·(]\s*id\s+[A-Za-z0-9_-]{6,}\)?\.?/g, '')
    .replace(/\b(doc|canvas|goal|topic|subject|task|revision|milestone)\s+[a-z0-9]{20,}\b/gi, 'the $1')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** What a change is called on a receipt, in the person's words (a tool's own sentence is written for agents). */
const DID: Record<string, string> = {
  add_task: 'Task added',
  update_task: 'Task changed',
  create_doc: 'Note made',
  update_doc: 'Note changed',
  append_to_doc: 'Added to the note',
  set_reminder: 'Reminder set',
  cancel_reminder: 'Reminder removed',
  add_focus: 'Added to today’s focus',
  add_pocket_note: 'Saved to your pocket',
  remember: 'Kept in mind',
  update_memory: 'What it keeps, updated',
  forget: 'Forgotten',
  log_work: 'Work logged',
  log_decision: 'Decision logged',
  schedule_revision: 'Reviews scheduled',
  create_goal: 'Goal made',
  add_week_target: 'Added to the week',
  create_subject: 'Subject made',
};

/** A receipt's two lines: what was done, and to what. */
export function receiptWords(tool: ChatTool): { title: string; detail: string | null } {
  const said = cleanResult(tool.result || '').replace(/\[[ xX]\]\s*/g, '');
  const did = DID[tool.name];
  if (!did) return { title: said || tool.name.replace(/_/g, ' '), detail: tool.detail && !said.includes(tool.detail) ? tool.detail : null };
  // A reminder's own sentence carries its time; for the rest the thing's name says enough.
  return { title: did, detail: tool.name === 'set_reminder' ? said || tool.detail || null : tool.detail || said || null };
}

/** Something Kaaga changed, with Undo. */
function Receipt({ itemKey, tool }: { itemKey: string; tool: ChatTool }) {
  const { c } = useTheme();
  const Icon = tool.undone ? Undo2 : Check;
  const words = receiptWords(tool);
  return (
    <View testID="receipt" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingLeft: 14, paddingRight: 4, borderRadius: radius.card, borderWidth: 1.5, borderColor: c.lineStrong }}>
      <Icon size={18} color={tool.undone ? c.ink3 : c.good} strokeWidth={2} />
      <View style={{ flex: 1, paddingVertical: 8 }}>
        <T v="row" c={tool.undone ? 'ink3' : 'ink1'}>
          {tool.undone ? 'Undone' : words.title}
        </T>
        {words.detail ? (
          <T v="meta" c="ink3" numberOfLines={2}>
            {words.detail}
          </T>
        ) : null}
      </View>
      {tool.editId && !tool.undone ? <Button kind="quiet" title="Undo" onPress={() => void chat.undo(itemKey, tool)} testID="receipt-undo" /> : null}
    </View>
  );
}

/** Something Kaaga may only do with his yes. */
function ActionCard({ itemKey, tool }: { itemKey: string; tool: ChatTool }) {
  const { c } = useTheme();
  const status = tool.action?.status ?? 'pending';
  const text =
    tool.action?.text ||
    cleanResult(tool.result)
      .replace(/^Asked:\s*/, '')
      .replace(/\.?\s*Waiting for (his|her|their|your) tap.*$/i, '');
  return (
    <View testID="action-card" style={{ borderRadius: radius.card, borderWidth: 1.5, borderColor: c.lineStrong, padding: 14, gap: space.s }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Hand size={16} color={c.ink3} strokeWidth={1.75} />
        <T v="meta" c="ink3">
          {status === 'pending' ? 'Waits for your yes' : status === 'accepted' ? 'Done, on your yes' : 'Dismissed'}
        </T>
      </View>
      <T v="row">{text}</T>
      {status === 'pending' ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button kind="main" title="Do it" onPress={() => void chat.decide(itemKey, tool, true)} testID="action-do" />
          <Button kind="out" title="Dismiss" onPress={() => void chat.decide(itemKey, tool, false)} testID="action-dismiss" />
        </View>
      ) : null}
    </View>
  );
}

export function Message({ item }: { item: Shown }) {
  const { c } = useTheme();
  if (item.role === 'user') {
    return (
      <View testID="mine" style={{ alignSelf: 'flex-end', maxWidth: '84%', backgroundColor: c.tint, paddingVertical: 11, paddingHorizontal: 15, borderRadius: 20, borderBottomRightRadius: 6 }}>
        {item.about ? (
          <T v="meta" c="ink3" numberOfLines={1} style={{ marginBottom: 2 }}>
            About: {item.about}
          </T>
        ) : null}
        <T v="body" selectable>
          {item.text}
        </T>
      </View>
    );
  }
  const receipts = item.tools.filter((t) => t.ok && t.level === 2);
  const actions = item.tools.filter((t) => t.ok && t.level === 3 && t.suggestionId);
  const broken = item.tools.filter((t) => !t.ok);
  return (
    <View testID="kaaga-says" style={{ gap: space.s, paddingRight: 22 }}>
      {/* What it did comes first: it happens first, and its words then speak of it ("Undo above"). */}
      {receipts.map((t, i) => (
        <Receipt key={`r${i}`} itemKey={item.key} tool={t} />
      ))}
      {actions.map((t, i) => (
        <ActionCard key={`a${i}`} itemKey={item.key} tool={t} />
      ))}
      {item.text ? <Markdown text={item.text} v="voice" /> : item.pending ? <Skeleton height={18} width="50%" /> : null}
      {broken.map((t, i) => (
        <View key={`b${i}`} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
          <CircleAlert size={16} color={c.attention} strokeWidth={1.75} style={{ marginTop: 2 }} />
          <T v="meta" c="attention" style={{ flex: 1 }}>
            A step didn’t work: {cleanResult(t.result) || t.name.replace(/_/g, ' ')}
          </T>
        </View>
      ))}
      {item.note ? (
        <T v="meta" c="ink3" testID="turn-note">
          {item.note}
        </T>
      ) : null}
    </View>
  );
}

/** A run of messages with a day mark where the day changes. */
export function Messages({ items, dayMarks = true }: { items: Shown[]; dayMarks?: boolean }) {
  return (
    <View style={{ gap: 18 }}>
      {items.map((m, i) => {
        const day = dayWords(m.at);
        const mark = dayMarks && (i === 0 || dayWords(items[i - 1]!.at) !== day);
        return (
          <View key={m.key} style={{ gap: 18 }}>
            {mark ? (
              <T v="meta" c="ink3" style={{ textAlign: 'center' }}>
                {day.replace(/^./, (ch) => ch.toUpperCase())}, {clockWords(m.at)}
              </T>
            ) : null}
            <Message item={m} />
          </View>
        );
      })}
    </View>
  );
}
