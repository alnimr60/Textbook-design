import React, { useMemo } from 'react';
import { mathToPlainText, parseMath, type MathNode } from '../utils/mathNotation';

/**
 * Draws a small math tree with normal HTML so the preview and the PDF
 * text layer use the same shapes and positions.
 */
export const MathExpression: React.FC<{
  source: string;
  borderColor?: string;
  className?: string;
}> = ({ source, borderColor = 'currentColor', className = '' }) => {
  const nodes = useMemo(() => parseMath(source), [source]);
  return (
    <span
      role="math"
      aria-label={mathToPlainText(source)}
      data-latex={source}
      className={`inline-flex items-center justify-center flex-wrap align-middle leading-normal ${className}`}
    >
      {renderNodes(nodes, borderColor, 'root')}
    </span>
  );
};

function renderNodes(nodes: MathNode[], borderColor: string, keyPrefix: string): React.ReactNode {
  return nodes.map((node, i) => {
    const key = `${keyPrefix}-${i}`;
    switch (node.type) {
      case 'text':
        return <React.Fragment key={key}>{node.value}</React.Fragment>;
      case 'row':
        return <React.Fragment key={key}>{renderNodes(node.children, borderColor, key)}</React.Fragment>;
      case 'frac':
        return (
          <span
            key={key}
            className="inline-flex flex-col items-center align-middle mx-1 leading-[1.15]"
          >
            <span className="px-1 pb-[1px] border-b" style={{ borderColor }}>
              {renderNodes(node.num, borderColor, `${key}-n`)}
            </span>
            <span className="px-1 pt-[1px]">{renderNodes(node.den, borderColor, `${key}-d`)}</span>
          </span>
        );
      case 'sqrt':
        return (
          <span key={key} className="inline-flex items-start align-middle mx-0.5 leading-none">
            <span aria-hidden="true" className="leading-none">
              √
            </span>
            <span className="pl-[2px] pt-[1px] border-t" style={{ borderColor }}>
              {renderNodes(node.body, borderColor, `${key}-s`)}
            </span>
          </span>
        );
      case 'sup':
        return (
          <sup key={key} className="text-[0.72em] leading-none align-super">
            {renderNodes(node.body, borderColor, `${key}-p`)}
          </sup>
        );
      case 'sub':
        return (
          <sub key={key} className="text-[0.72em] leading-none align-sub">
            {renderNodes(node.body, borderColor, `${key}-b`)}
          </sub>
        );
      default:
        return null;
    }
  });
}
