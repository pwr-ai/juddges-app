"use client";

import * as React from "react";
import { useState, useRef, useEffect, useCallback } from "react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge, UserMessage, AssistantMessage, AIBadge } from "@/lib/styles/components";
import { Loader2, User, Bot, FileJson } from "lucide-react";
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
    <div className="h-full w-full flex flex-col relative overflow-hidden">
      {/* Editorial Background */}
      <div className="absolute inset-0 bg-parchment border-l border-rule" />

      {/* Content */}
      <div className="relative z-10 h-full flex flex-col">
        {/* Header */}
        <div className="flex-shrink-0 px-4 py-3 border-b border-rule">
          <div className="flex items-center gap-2">
            <h3 className="font-display text-base font-semibold text-ink">
              AI Schema Generator
            </h3>
            <AIBadge text="AI" />
          </div>
        </div>

        {/* Scrollable content area - messages + input together */}
        <div ref={scrollAreaRef} className="flex-1 overflow-hidden">
          <ScrollArea className="h-full">
            <div className="px-3 py-4 flex flex-col min-h-full">
              {/* Messages from top */}
              <div className="flex-1">
                {messages.length === 0 ? (
                  /* Empty state hint */
                  <div className="mb-4 p-3 rounded-none bg-muted/30 border border-rule">
                    <div className="flex items-start gap-2">
                      <Bot className="h-4 w-4 text-ink-soft mt-0.5 flex-shrink-0" />
                      <p className="text-xs text-ink-soft leading-relaxed">
                        Describe what information to extract. Use questions like
                        {" "}
                        &quot;Is there a penalty?&quot;
                        {" "}
                        for boolean fields, or specify field types directly.
                      </p>
                    </div>
                  </div>
                ) : (
                  /* Message list */
                  <div className="space-y-3 mb-4">
                    {messages.map((message) => (
                      <div
                        key={message.id}
                        className={cn(
                          "flex gap-2",
                          message.role === "user" ? "justify-end" : "justify-start"
                        )}
                      >
                        {message.role === "assistant" && (
                          <div className="flex-shrink-0 w-6 h-6 border border-rule bg-muted/40 flex items-center justify-center mt-0.5 text-ink">
                            <Bot className="h-3.5 w-3.5" />
                          </div>
                        )}
                        {message.role === "user" ? (
                          <UserMessage className="max-w-[90%]">
                            <p className="text-xs leading-relaxed whitespace-pre-wrap">{message.content}</p>
                          </UserMessage>
                        ) : (
                          <AssistantMessage className="max-w-[90%]">
                            <p className="text-xs leading-relaxed whitespace-pre-wrap">{message.content}</p>
                            {message.schema && (
                              <div className="mt-2 pt-2 border-t border-rule flex items-center gap-2">
                                <Badge variant="secondary" className="font-mono text-[10px] px-1.5 py-0.5">
                                  <FileJson className="h-2.5 w-2.5 mr-1" />
                                  Schema Updated
                                </Badge>
                                {message.affected_fields && message.affected_fields.length > 0 && (
                                  <span className="font-mono text-[10px] text-ink-soft">
                                    {message.affected_fields.length} field(s)
                                  </span>
                                )}
                              </div>
                            )}
                          </AssistantMessage>
                        )}
                        {message.role === "user" && (
                          <div className="flex-shrink-0 w-6 h-6 border border-rule bg-ink flex items-center justify-center mt-0.5 text-white">
                            <User className="h-3.5 w-3.5" />
                          </div>
                        )}
                      </div>
                    ))}

                    {/* Loading indicator */}
                    {isGenerating && (
                      <div className="flex gap-2 justify-start">
                        <div className="flex-shrink-0 w-6 h-6 border border-rule bg-muted/40 flex items-center justify-center mt-0.5 text-ink">
                          <Bot className="h-3.5 w-3.5 animate-pulse" />
                        </div>
                        <div className="border border-rule bg-parchment px-3 py-2">
                          <div className="flex items-center gap-2">
                            <Loader2 className="h-3 w-3 animate-spin text-ink" />
                            <span className="font-mono text-xs text-ink-soft">Generating schema...</span>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Input area - right after messages */}
 <div className="sticky bottom-0 pt-2">
 {/* Extraction Instructions - collapsible */}
 <ExtractionInstructionsPanel
 value={extractionInstructions}
 onChange={handleInstructionsChange}
 disabled={isGenerating}
 />

 {/* Chat input */}
 <div className="mt-2">
 <ChatInput
 ref={chatInputRef}
 value={input}
 onChange={setInput}
 onSubmit={handleSubmit}
 placeholder="Describe fields to extract..."
 disabled={isGenerating}
 isLoading={isGenerating}
 />
 </div>
 </div>

 <div ref={messagesEndRef} />
 </div>
 </ScrollArea>
 </div>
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
