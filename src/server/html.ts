import { is, selectAll } from 'css-select';
import {
  cloneNode,
  hasChildren,
  isTag,
  type AnyNode,
  type ChildNode,
  type Element,
} from 'domhandler';
import { removeElement, textContent, uniqueSort } from 'domutils';
import { parse, serializeOuter } from 'parse5';
import { adapter as treeAdapter } from 'parse5-htmlparser2-tree-adapter';

/** The small part of the jQuery API that the page parsers need. */
class Selection {
  constructor(private readonly nodes: AnyNode[]) {}

  get length(): number {
    return this.nodes.length;
  }

  private get elements(): Element[] {
    return this.nodes.filter(isTag);
  }

  attr(name: string): string | undefined {
    return this.elements[0]?.attribs[name];
  }

  children(selector: string): Selection {
    const children = this.nodes.flatMap((node) =>
      hasChildren(node) ? node.children.filter(isTag) : []
    );
    return new Selection(children.filter((child) => is(child, selector)));
  }

  clone(): Selection {
    return new Selection(this.nodes.map((node) => cloneNode(node, true)));
  }

  closest(selector: string): Selection {
    const matches = this.elements.flatMap((element) => {
      let current: AnyNode | null = element;
      while (current && !(isTag(current) && is(current, selector)))
        current = current.parent;
      return current ? [current] : [];
    });
    return new Selection([...new Set(matches)]);
  }

  each(callback: (index: number, element: Element) => void): void {
    this.elements.forEach((element, index) => callback(index, element));
  }

  find(selector: string): Selection {
    const matches = this.nodes.flatMap((node) =>
      selectAll<AnyNode, Element>(selector, node)
    );
    return new Selection(this.nodes.length > 1 ? uniqueSort(matches) : matches);
  }

  first(): Selection {
    return new Selection(this.nodes.slice(0, 1));
  }

  hasClass(name: string): boolean {
    return this.elements.some((element) =>
      (element.attribs.class ?? '').split(/\s+/).includes(name)
    );
  }

  remove(): void {
    for (const node of this.nodes) removeElement(node as ChildNode);
  }

  text(): string {
    return textContent(this.nodes);
  }

  toArray(): Element[] {
    return this.elements;
  }
}

export function load(html: string) {
  const root = new Selection([parse(html, { treeAdapter })]);
  return Object.assign(
    (target: string | Element) =>
      typeof target === 'string' ? root.find(target) : new Selection([target]),
    {
      html: (element: Element) => serializeOuter(element, { treeAdapter }),
      root: () => root,
    }
  );
}
