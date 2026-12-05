import { useRef } from 'react'
import { CKEditor } from '@ckeditor/ckeditor5-react'
import {
  BlockQuote,
  Bold,
  ClassicEditor,
  Essentials,
  Heading,
  Italic,
  Link,
  List,
  Paragraph,
  Underline,
  Undo,
} from 'ckeditor5'
import 'ckeditor5/ckeditor5.css'

import { Button } from '@/components/ui/button'

export interface EditorToken {
  token: string
  label: string
}

interface RichTokenEditorProps {
  id: string
  value: string
  onChange: (html: string) => void
  tokens?: EditorToken[]
  placeholder?: string
  sampleTemplate?: string
}

export function RichTokenEditor({
  id,
  value,
  onChange,
  tokens = [],
  placeholder,
  sampleTemplate,
}: RichTokenEditorProps) {
  const editorRef = useRef<ClassicEditor | null>(null)

  function handleInsertToken(token: string) {
    const editor = editorRef.current
    if (!editor) {
      onChange(`${value}${token}`)
      return
    }
    editor.model.change((writer) => {
      const insertPosition = editor.model.document.selection.getFirstPosition()
      if (insertPosition) {
        writer.insertText(token, insertPosition)
      }
    })
    editor.editing.view.focus()
  }

  return (
    <div id={id} className="space-y-2">
      {(tokens.length > 0 || sampleTemplate) && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/40 px-2.5 py-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {tokens.length > 0 && (
              <span className="mr-1 text-xs font-medium text-muted-foreground">
                Insert token:
              </span>
            )}
            {tokens.map((item) => (
              <Button
                key={item.token}
                type="button"
                size="xs"
                variant="outline"
                onClick={() => handleInsertToken(item.token)}
                title={`Insert ${item.token}`}
                className="h-6 font-mono text-[11px]"
              >
                {item.token}
              </Button>
            ))}
          </div>

          {sampleTemplate && (
            <Button
              type="button"
              size="xs"
              variant="ghost"
              onClick={() => onChange(sampleTemplate)}
            >
              Load sample template
            </Button>
          )}
        </div>
      )}

      <div className="ck-shadcn-wrapper overflow-hidden rounded-lg border border-input bg-background">
        <CKEditor
          editor={ClassicEditor}
          data={value}
          config={{
            licenseKey: 'GPL',
            plugins: [
              Essentials,
              Paragraph,
              Heading,
              Bold,
              Italic,
              Underline,
              Link,
              List,
              BlockQuote,
              Undo,
            ],
            toolbar: [
              'undo',
              'redo',
              '|',
              'heading',
              '|',
              'bold',
              'italic',
              'underline',
              '|',
              'link',
              'bulletedList',
              'numberedList',
              'blockQuote',
            ],
            placeholder,
          }}
          onReady={(editor) => {
            editorRef.current = editor
          }}
          onChange={(_, editor) => {
            onChange(editor.getData())
          }}
        />
      </div>
    </div>
  )
}
