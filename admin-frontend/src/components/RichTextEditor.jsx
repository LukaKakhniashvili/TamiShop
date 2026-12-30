import { useEffect, useRef, useState } from 'react';
import { richHtml, storedHtml } from '../utils/image';
import { localized, useTr } from '../utils/i18n';
import Icon from './Icon';
import { MediaButton } from './MediaPicker';

const SAFE_LINK = /^(\/(?!\/)|https?:\/\/|mailto:|tel:)/i;
const escape = (value) => String(value).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/**
 * ფორმატირებული ტექსტის რედაქტორი: სათაურები, სიები, ბმული, ცხრილი და სურათი ბიბლიოთეკიდან.
 * დაშვებულ ტეგებს საბოლოოდ სერვერი განსაზღვრავს (backend/utils/sanitize.js).
 */
const RichTextEditor = ({ defaultValue, onChange, label }) => {
  const { tr } = useTr();
  const editorRef = useRef(null);
  const range = useRef(null);
  const [link, setLink] = useState(null); // null — ველი დახურულია

  // შიგთავსი მხოლოდ გახსნისას იწერება, რომ აკრეფისას კურსორი არ გადახტეს
  useEffect(() => {
    editorRef.current.innerHTML = richHtml(defaultValue);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const emit = () => onChange?.(storedHtml(editorRef.current.innerHTML));
  // ბმულისა და სურათის ფანჯარა ფოკუსს იღებს — მონიშვნა მანამდე ინახება
  const remember = () => {
    const selection = window.getSelection();
    if (selection.rangeCount && editorRef.current.contains(selection.anchorNode)) range.current = selection.getRangeAt(0).cloneRange();
  };
  const execute = (command, arg = null) => {
    const focused = document.activeElement === editorRef.current; // ფოკუსით მიმდინარე მონიშვნა ზუსტია
    editorRef.current.focus();
    if (!focused && range.current) {
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range.current);
    }
    range.current = null;
    document.execCommand(command, false, arg);
    emit();
  };
  const applyLink = () => {
    const url = link.trim();
    if (!SAFE_LINK.test(url)) return;
    if (!range.current || range.current.collapsed) execute('insertHTML', `<a href="${escape(url)}">${escape(url)}</a>`);
    else execute('createLink', url);
    setLink(null);
  };
  const insertImage = ([src], [item]) => execute('insertHTML', `${richHtml(`<img src="${escape(src)}" alt="${escape(localized(item, 'alt'))}">`)}<p><br></p>`);
  const cells = (tag, n) => Array.from({ length: n }, () => `<${tag}><br></${tag}>`).join('');
  const insertTable = () => execute('insertHTML', `<table><thead><tr>${cells('th', 3)}</tr></thead><tbody>${`<tr>${cells('td', 3)}</tr>`.repeat(2)}</tbody></table><p><br></p>`);

  const button = (title, content, action) => (
    <button type="button" className="rte-btn" title={title} aria-label={title} onMouseDown={(e) => e.preventDefault()} onClick={action}>{content}</button>
  );
  return (
    <div className="rte">
      <div className="rte-toolbar" role="toolbar" aria-label={tr('ტექსტის ფორმატირება', 'Text formatting')}>
        <select className="select" value="" aria-label={tr('აბზაცის სტილი', 'Paragraph style')} onMouseDown={remember} onKeyDown={remember} onChange={(e) => execute('formatBlock', e.target.value)}>
          <option value="" disabled>{tr('სტილი', 'Style')}</option>
          <option value="h2">{tr('სათაური', 'Heading')}</option>
          <option value="h3">{tr('ქვესათაური', 'Subheading')}</option>
          <option value="h4">{tr('მცირე სათაური', 'Small heading')}</option>
          <option value="p">{tr('აბზაცი', 'Paragraph')}</option>
          <option value="blockquote">{tr('ციტატა', 'Quote')}</option>
        </select>
        <span className="rte-sep" />
        {button(tr('მუქი', 'Bold'), <b>B</b>, () => execute('bold'))}
        {button(tr('დახრილი', 'Italic'), <i>I</i>, () => execute('italic'))}
        {button(tr('ხაზგასმული', 'Underline'), <u>U</u>, () => execute('underline'))}
        <span className="rte-sep" />
        {button(tr('სია', 'Bulleted list'), '•', () => execute('insertUnorderedList'))}
        {button(tr('დანომრილი სია', 'Numbered list'), '1.', () => execute('insertOrderedList'))}
        <span className="rte-sep" />
        <button type="button" className="btn btn-ghost btn-sm" onMouseDown={(e) => { e.preventDefault(); remember(); }} onClick={() => setLink('')}>{tr('ბმული', 'Link')}</button>
        {button(tr('ბმულის მოხსნა', 'Remove link'), <Icon name="x" size={15} />, () => execute('unlink'))}
        <button type="button" className="btn btn-ghost btn-sm" onMouseDown={(e) => e.preventDefault()} onClick={insertTable}>{tr('ცხრილი', 'Table')}</button>
        <span onMouseDownCapture={remember}><MediaButton onSelect={insertImage} /></span>
        <span className="rte-sep" />
        <select className="select" defaultValue="3" aria-label={tr('ფონტის ზომა', 'Font size')} onMouseDown={remember} onKeyDown={remember} onChange={(e) => execute('fontSize', e.target.value)}>
          <option value="1">{tr('პატარა', 'Small')}</option>
          <option value="3">{tr('საშუალო', 'Normal')}</option>
          <option value="5">{tr('დიდი', 'Large')}</option>
          <option value="7">{tr('ძალიან დიდი', 'Very large')}</option>
        </select>
        <input type="color" className="rte-color" defaultValue="#000000" onMouseDown={remember} onChange={(e) => execute('foreColor', e.target.value)} aria-label={tr('ტექსტის ფერი', 'Text colour')} title={tr('ტექსტის ფერი', 'Text colour')} />
        {button(tr('ფორმატირების მოხსნა', 'Clear formatting'), <s>T</s>, () => execute('removeFormat'))}
      </div>
      {link !== null && (
        <div className="rte-link">
          <input
            className="input input-sm" value={link} autoFocus placeholder={tr('/delivery ან https://...', '/delivery or https://...')} aria-label={tr('ბმულის მისამართი', 'Link address')} aria-invalid={Boolean(link) && !SAFE_LINK.test(link.trim())}
            onChange={(e) => setLink(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') { e.preventDefault(); applyLink(); }
              if (e.key === 'Escape') { e.stopPropagation(); setLink(null); }
            }}
          />
          <button type="button" className="btn btn-sm btn-primary" disabled={!SAFE_LINK.test(link.trim())} onClick={applyLink}>{tr('ჩასმა', 'Insert')}</button>
          <button type="button" className="btn btn-sm" onClick={() => setLink(null)}>{tr('გაუქმება', 'Cancel')}</button>
        </div>
      )}
      <div ref={editorRef} className="rte-content rich-text" contentEditable="true" suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label={label || tr('ტექსტი', 'Text')} onInput={emit} onBlur={remember} />
    </div>
  );
};
export default RichTextEditor;
