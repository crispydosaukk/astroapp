import React, { useMemo } from 'react';
import { StyleProp, TextStyle, View } from 'react-native';
import { lh, Text } from '@/components/Text';

interface MarkdownTextProps {
  content: string;
  baseStyle?: StyleProp<TextStyle>;
  boldColor?: string;
  headingColor?: string;
  bulletColor?: string;
}

/**
 * Renders **bold**, *italic*, headings (### / ## / #), and bullets (- / * / • / 1.)
 * cleanly without leaking raw Markdown asterisks (* or **) to the user.
 */
function renderInlineTokens(
  raw: string,
  baseStyle: StyleProp<TextStyle>,
  boldColor: string
): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  // Match **bold** or *italic* cleanly across non-newline spans
  const tokenRegex = /\*\*([^\n]+?)\*\*|\*([^*\n]+?)\*/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let keyCounter = 0;

  while ((match = tokenRegex.exec(raw)) !== null) {
    if (match.index > lastIdx) {
      const plain = raw.slice(lastIdx, match.index).replace(/\*\*/g, '').replace(/\*/g, '');
      if (plain) {
        nodes.push(plain);
      }
    }

    if (match[1] !== undefined) {
      const cleanBold = match[1].replace(/\*\*/g, '').replace(/\*/g, '');
      nodes.push(
        <Text
          key={`b_${keyCounter++}`}
          style={[baseStyle, { fontWeight: '800', color: boldColor }]}
        >
          {cleanBold}
        </Text>
      );
    } else if (match[2] !== undefined) {
      const cleanItalic = match[2].replace(/\*/g, '');
      nodes.push(
        <Text
          key={`i_${keyCounter++}`}
          style={[baseStyle, { fontStyle: 'italic', fontWeight: '600' }]}
        >
          {cleanItalic}
        </Text>
      );
    }

    lastIdx = tokenRegex.lastIndex;
  }

  if (lastIdx < raw.length) {
    const tail = raw.slice(lastIdx).replace(/\*\*/g, '').replace(/\*/g, '');
    if (tail) {
      nodes.push(tail);
    }
  }

  return nodes.length > 0 ? nodes : [raw.replace(/\*\*/g, '').replace(/\*/g, '')];
}

export const MarkdownText = React.memo(function MarkdownText({
  content,
  baseStyle,
  boldColor = '#075E54',
  headingColor = '#075E54',
  bulletColor = '#008069',
}: MarkdownTextProps) {
  const blocks = useMemo(() => {
    if (!content) return [];
    const normalized = content
      .replace(/\r\n/g, '\n')
      .replace(/^#+\s*$/gm, '')
      .replace(/([^\n])\n(###?\s+)/g, '$1\n\n$2')
      .trim();

    return normalized
      .split(/\n{2,}/)
      .map((b) => b.trim())
      .filter(Boolean);
  }, [content]);

  if (!content || blocks.length === 0) return null;

  return (
    <View style={{ gap: 6 }}>
      {blocks.map((block, bIdx) => {
        // Heading block
        if (/^#{1,6}\s+/.test(block)) {
          const lines = block.split('\n').filter(Boolean);
          const headingLine = lines[0].replace(/^#{1,6}\s+/, '').trim();
          const remaining = lines.slice(1).join('\n').trim();
          return (
            <View key={`h_${bIdx}`} style={{ gap: 4 }}>
              <Text
                style={[
                  baseStyle,
                  {
                    fontWeight: '800',
                    color: headingColor,
                    marginTop: bIdx > 0 ? 4 : 0,
                  },
                ]}
              >
                {renderInlineTokens(headingLine, [baseStyle, { fontWeight: '800', color: headingColor }], headingColor)}
              </Text>
              {remaining ? (
                <Text style={[baseStyle, lh(14, 1.48)]}>
                  {renderInlineTokens(remaining, baseStyle, boldColor)}
                </Text>
              ) : null}
            </View>
          );
        }

        // Line-by-line inspection inside block to support mixed bullets and text
        const lines = block
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean);

        const isBulletLine = (line: string) =>
          line.startsWith('•') ||
          /^[-*]\s+/.test(line) ||
          /^\d+[\.\)]\s+/.test(line);

        if (lines.length > 0 && lines.some(isBulletLine)) {
          return (
            <View key={`l_${bIdx}`} style={{ gap: 4 }}>
              {lines.map((line, lIdx) => {
                if (isBulletLine(line)) {
                  const numMatch = line.match(/^(\d+[\.\)])\s+(.*)$/);
                  const bulletSymbol = numMatch ? numMatch[1] : '•';
                  const cleanLine = numMatch
                    ? numMatch[2]
                    : line.replace(/^[•\-*]\s*/, '').trim();
                  return (
                    <View
                      key={`li_${bIdx}_${lIdx}`}
                      style={{ flexDirection: 'row', alignItems: 'flex-start', paddingLeft: 2 }}
                    >
                      <Text
                        style={[
                          baseStyle,
                          {
                            color: bulletColor,
                            fontWeight: '800',
                            marginRight: 6,
                            minWidth: 10,
                          },
                        ]}
                      >
                        {bulletSymbol}
                      </Text>
                      <Text style={[baseStyle, { flex: 1 }]}>
                        {renderInlineTokens(cleanLine, baseStyle, boldColor)}
                      </Text>
                    </View>
                  );
                }

                return (
                  <Text key={`lp_${bIdx}_${lIdx}`} style={baseStyle}>
                    {renderInlineTokens(line, baseStyle, boldColor)}
                  </Text>
                );
              })}
            </View>
          );
        }

        return (
          <Text key={`p_${bIdx}`} style={baseStyle}>
            {renderInlineTokens(block, baseStyle, boldColor)}
          </Text>
        );
      })}
    </View>
  );
});
