"use client";

import * as React from "react";
import { useState, useRef, useEffect, useCallback } from "react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { UserMessage, AssistantMessage } from "@/lib/styles/components";
import { Loader2, FileJson } from "lucide-react";
import { cn } from "@/lib/utils";
import { ChatInput } from "@/lib/styles/components";
import type { SchemaMessage } from "./types";
import { ExtractionInstructionsPanel } from "./ExtractionInstructionsPanel";
import { logger } from "@/lib/logger";
import { buildExistingFieldPayload } from "@/lib/schema-editor/existing-fields";

/**
 * Props for the ChatPane component
 */
interface ChatPaneProps {
 /** Session identifier for the schema */
 sessionId: string;
 /** Optional collection ID */
 collectionId?: string;
 /** Optional collection name for display */
 collectionName?: string;
 /** Optional schema ID for updating existing schema */
 schemaId?: string;
 /** Optional schema name */
 schemaName?: string;
 /** Optional schema description */
 schemaDescription?: string;
 /** Initial extraction instructions value */
 extractionInstructions?: string;
 /** Current schema fields (for extending existing schema) */
 currentSchemaFields?: Record<string, unknown>;
 /** Callback when schema is generated */
 onSchemaGenerated?: (schema: Record<string, unknown>, generatedPrompt: string) => void;
 /** Callback when extraction instructions change */
 onInstructionsChange?: (instructions: string) => void;
 /** Focus the chat input once on mount (AI Assistant entry) */
 autoFocusChat?: boolean;
}

/**
 * ChatPane - Right sidebar of the Schema Studio with AI chat interface
 *
 * Provides AI-powered schema generation from natural language descriptions.
 *
 * @example
 * ```tsx
 * <ChatPane
 * sessionId="session-123"
 * collectionId="collection-456"
 * collectionName="Tax Documents"
 * onSchemaGenerated={(schema, prompt) => console.log(schema)}
 * />
 * ```
 */
export function ChatPane({
 sessionId,
 collectionId,
 collectionName,
 schemaId,
 schemaName,
 schemaDescription,
 extractionInstructions: initialInstructions ="",
 currentSchemaFields,
 onSchemaGenerated,
 onInstructionsChange,
 autoFocusChat = false,
}: ChatPaneProps) {
 // State management
 const [messages, setMessages] = useState<SchemaMessage[]>([]);
 const [input, setInput] = useState("");
 const [isGenerating, setIsGenerating] = useState(false);
 const [extractionInstructions, setExtractionInstructions] = useState(initialInstructions);
 const messagesEndRef = useRef<HTMLDivElement>(null);
 const scrollAreaRef = useRef<HTMLDivElement>(null);
 const chatInputRef = useRef<HTMLTextAreaElement>(null);

 // Focus the chat input once on arrival from the AI Assistant option
 useEffect(() => {
 if (autoFocusChat) chatInputRef.current?.focus();
 // eslint-disable-next-line react-hooks/exhaustive-deps
 }, []);

 // Handle extraction instructions change
 const handleInstructionsChange = useCallback(
 (newInstructions: string) => {
 setExtractionInstructions(newInstructions);
 onInstructionsChange?.(newInstructions);
 },
 [onInstructionsChange]
 );

 // Auto-scroll to bottom when new messages arrive
 const scrollToBottom = () => {
 // Find the ScrollArea viewport element
 const viewport = scrollAreaRef.current?.querySelector('[data-slot="scroll-area-viewport"]') as HTMLElement;
 if (viewport) {
 // Use scrollTop to scroll within the container, not the page
 viewport.scrollTop = viewport.scrollHeight;
 }
 };

 useEffect(() => {
 // Only scroll when messages actually change (new message added)
 if (messages.length > 0) {
 // Use requestAnimationFrame to ensure DOM is updated
 requestAnimationFrame(() => {
 scrollToBottom();
 });
 }
 }, [messages.length]);

 /**
 * Handle sending a message to the AI
 */
 const handleSendMessage = async (content: string) => {
 if (!content.trim() || isGenerating) return;

 // Add user message
 const userMessage: SchemaMessage = {
 id: `msg-${Date.now()}`,
 role: "user",
 content,
 timestamp: new Date(),
 };

 setMessages((prev) => [...prev, userMessage]);
 setIsGenerating(true);

 try {
 // Existing fields: the full property definition (enum, items, format, ...)
 // plus the legacy field_name/field_type/description keys.
 const existingFields = currentSchemaFields
 ? Object.entries(currentSchemaFields).map(([name, field]) => buildExistingFieldPayload(name, field))
 : null;

 // Call the simple schema generation API
 const response = await fetch('/api/schema-generator/simple', {
 method: 'POST',
 headers: { 'Content-Type': 'application/json' },
 body: JSON.stringify({
 message: content,
 schema_name: schemaName || "InformationExtraction",
 schema_description: schemaDescription || null,
 existing_fields: existingFields,
 extraction_instructions: extractionInstructions || null,
 session_id: sessionId,
 collection_id: collectionId || null,
 })
 });

 if (!response.ok) {
 const errorData = await response.json().catch(() => ({}));
 throw new Error(errorData.detail || `Failed to generate schema: ${response.status}`);
 }

 const data = await response.json();

 if (data.success && data.schema) {
 // Extract field names for the affected_fields display
 const affectedFields = Object.keys(data.schema.properties || {});

 const assistantMessage: SchemaMessage = {
 id: `msg-${Date.now()}`,
 role: "assistant",
 content: data.message || "Schema generated successfully.",
 timestamp: new Date(),
 schema: data.schema,
 affected_fields: affectedFields,
 };

 setMessages((prev) => [...prev, assistantMessage]);

 // Notify parent component about the generated schema
 onSchemaGenerated?.(data.schema, data.generated_prompt || "");
 } else {
 throw new Error(data.message || "Failed to generate schema");
 }

 } catch (error) {
 logger.error("Error in schema generation: ", error);

 const errorMessage: SchemaMessage = {
 id: `msg-${Date.now()}`,
 role: "assistant",
 content: error instanceof Error
 ? `Sorry, I encountered an error: ${error.message}. Please try again.`
 : "Sorry, I encountered an error while processing your request. Please try again.",
 timestamp: new Date(),
 };

 setMessages((prev) => [...prev, errorMessage]);
 } finally {
 setIsGenerating(false);
 }
 };

 const handleSubmit = (e?: React.FormEvent) => {
 e?.preventDefault();
 if (!input.trim() || isGenerating) return;
 handleSendMessage(input.trim());
 setInput("");
 };

 // Suggested prompts for new users (hidden but kept in code)
 const suggestedPrompts = [
"Extract all legal entities and their roles from the documents",
"I need to extract dates, monetary amounts, and case numbers",
"Create a schema for contract details including parties and terms",
"Extract tax-related information like rates and deductions",
"Generate a schema for court decisions and justifications",
 ];

 const hasSchema = messages.some((m) => m.schema);

 return (
    <div className="flex h-full w-full flex-col overflow-hidden border-l border-border bg-card">
      <div className="flex h-10 flex-shrink-0 items-center border-b border-border px-4">
        <h3 className="text-sm font-medium text-foreground">Assistant</h3>
      </div>

      <div ref={scrollAreaRef} className="flex-1 overflow-hidden">
        <ScrollArea className="h-full">
          <div className="flex min-h-full flex-col px-4 py-4">
            <div className="flex-1">
              {messages.length === 0 ? (
                <p className="mb-4 text-sm leading-5 text-ink-soft">
                  Describe what to pull out of each judgment and the assistant adds the fields. A question such as &quot;Was a penalty imposed?&quot; becomes a yes or no field.
                </p>
              ) : (
                <div className="mb-4 flex flex-col gap-3">
                  {messages.map((message) => (
                    <div
                      key={message.id}
                      className={cn("flex", message.role === "user" ? "justify-end" : "justify-start")}
                    >
                      {message.role === "user" ? (
                        <UserMessage className="max-w-[90%]">
                          <p className="whitespace-pre-wrap text-sm leading-5">{message.content}</p>
                        </UserMessage>
                      ) : (
                        <AssistantMessage className="max-w-[90%]">
                          <p className="whitespace-pre-wrap text-sm leading-5">{message.content}</p>
                          {message.schema && (
                            <p className="mt-2 flex items-center gap-1.5 border-t border-border pt-2 text-sm text-ink-muted">
                              <FileJson className="size-4" aria-hidden />
                              Schema updated
                              {message.affected_fields && message.affected_fields.length > 0 && (
                                <span className="tabular-nums">
                                  , {message.affected_fields.length} {message.affected_fields.length === 1 ? "field" : "fields"}
                                </span>
                              )}
                            </p>
                          )}
                        </AssistantMessage>
                      )}
                    </div>
                  ))}

                  {isGenerating && (
                    <p className="flex items-center gap-2 text-sm text-ink-muted" aria-live="polite">
                      <Loader2 className="size-4 animate-spin" aria-hidden />
                      Drafting fields
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="sticky bottom-0 flex flex-col gap-2 bg-card pt-2">
              <ExtractionInstructionsPanel
                value={extractionInstructions}
                onChange={handleInstructionsChange}
                disabled={isGenerating}
              />
              <ChatInput
                ref={chatInputRef}
                value={input}
                onChange={setInput}
                onSubmit={handleSubmit}
                placeholder="Describe the fields you need"
                disabled={isGenerating}
                isLoading={isGenerating}
              />
            </div>

            <div ref={messagesEndRef} />
          </div>
        </ScrollArea>
      </div>
    </div>
  );
}

/**
 * TODO: Implementation checklist
 *
 * [x] Create base UI structure with message display
 * [x] Implement suggested prompts for new users
 * [x] Add auto-scroll to latest message
 * [x] Handle user input and submission
 * [x] Connect to actual chat API endpoint (simple LangChain chain)
 * [x] Parse schema changes from AI responses
 * [x] Show affected fields count in messages
 * [ ] Implement real-time message streaming
 * [ ] Highlight affected fields in messages
 * [ ] Add message reactions/feedback
 * [ ] Implement message history persistence
 * [ ] Add contextual tips based on schema state
 * [ ] Support message editing/regeneration
 * [ ] Add file upload for example documents
 * [ ] Implement conversation branching
 */
