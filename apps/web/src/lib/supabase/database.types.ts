
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "accounts": {
                  Row: {
                    "client_id": string,"code": string,"created_at": string,"created_by": string | null,"external_ref": string | null,"id": string,"is_active": boolean,"is_group": boolean,"name": string,"parent_id": string | null,"type": Database["public"]['Enums']["account_type"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id": string,"code": string,"created_at"?: string,"created_by"?: string | null,"external_ref"?: string | null,"id"?: string,"is_active"?: boolean,"is_group"?: boolean,"name": string,"parent_id"?: string | null,"type": Database["public"]['Enums']["account_type"],"updated_at"?: string
                  }
                  Update: {
                    "client_id"?: string,"code"?: string,"created_at"?: string,"created_by"?: string | null,"external_ref"?: string | null,"id"?: string,"is_active"?: boolean,"is_group"?: boolean,"name"?: string,"parent_id"?: string | null,"type"?: Database["public"]['Enums']["account_type"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "accounts_client_id_fkey"
      columns: ["client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "accounts_parent_id_fkey"
      columns: ["parent_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id"]
    }
                  ]
                },"agent_events": {
                  Row: {
                    "client_id": string,"created_at": string,"data": NonNullable<Json>,"id": number,"level": Database["public"]['Enums']["event_level"],"message": string,"task_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id": string,"created_at"?: string,"data"?: NonNullable<Json>,"id"?: never,"level"?: Database["public"]['Enums']["event_level"],"message": string,"task_id": string
                  }
                  Update: {
                    "client_id"?: string,"created_at"?: string,"data"?: NonNullable<Json>,"id"?: never,"level"?: Database["public"]['Enums']["event_level"],"message"?: string,"task_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "agent_events_client_id_fkey"
      columns: ["client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "agent_events_task_id_fkey"
      columns: ["task_id"]
isOneToOne: false
      referencedRelation: "agent_tasks"
      referencedColumns: ["id"]
    }
                  ]
                },"agent_outputs": {
                  Row: {
                    "agent": Database["public"]['Enums']["agent_kind"],"body": NonNullable<Json>,"client_id": string,"created_at": string,"created_by": string | null,"id": string,"kind": string,"period_end": string | null,"period_start": string | null,"provider": Database["public"]['Enums']["ai_provider"],"task_id": string | null,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "agent": Database["public"]['Enums']["agent_kind"],"body": NonNullable<Json>,"client_id": string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"kind": string,"period_end"?: string | null,"period_start"?: string | null,"provider": Database["public"]['Enums']["ai_provider"],"task_id"?: string | null,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "agent"?: Database["public"]['Enums']["agent_kind"],"body"?: NonNullable<Json>,"client_id"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"kind"?: string,"period_end"?: string | null,"period_start"?: string | null,"provider"?: Database["public"]['Enums']["ai_provider"],"task_id"?: string | null,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "agent_outputs_client_id_fkey"
      columns: ["client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "agent_outputs_task_id_fkey"
      columns: ["task_id"]
isOneToOne: false
      referencedRelation: "agent_tasks"
      referencedColumns: ["id"]
    }
                  ]
                },"agent_tasks": {
                  Row: {
                    "agent": Database["public"]['Enums']["agent_kind"],"attempts": number,"client_id": string,"confidence": number | null,"created_at": string,"created_by": string | null,"document_id": string | null,"error": string | null,"finished_at": string | null,"id": string,"input": NonNullable<Json>,"next_attempt_at": string | null,"output": Json | null,"parent_task_id": string | null,"provider": Database["public"]['Enums']["ai_provider"] | null,"started_at": string | null,"status": Database["public"]['Enums']["task_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "agent": Database["public"]['Enums']["agent_kind"],"attempts"?: number,"client_id": string,"confidence"?: number | null,"created_at"?: string,"created_by"?: string | null,"document_id"?: string | null,"error"?: string | null,"finished_at"?: string | null,"id"?: string,"input"?: NonNullable<Json>,"next_attempt_at"?: string | null,"output"?: Json | null,"parent_task_id"?: string | null,"provider"?: Database["public"]['Enums']["ai_provider"] | null,"started_at"?: string | null,"status"?: Database["public"]['Enums']["task_status"],"updated_at"?: string
                  }
                  Update: {
                    "agent"?: Database["public"]['Enums']["agent_kind"],"attempts"?: number,"client_id"?: string,"confidence"?: number | null,"created_at"?: string,"created_by"?: string | null,"document_id"?: string | null,"error"?: string | null,"finished_at"?: string | null,"id"?: string,"input"?: NonNullable<Json>,"next_attempt_at"?: string | null,"output"?: Json | null,"parent_task_id"?: string | null,"provider"?: Database["public"]['Enums']["ai_provider"] | null,"started_at"?: string | null,"status"?: Database["public"]['Enums']["task_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "agent_tasks_client_id_fkey"
      columns: ["client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "agent_tasks_document_id_fkey"
      columns: ["document_id"]
isOneToOne: false
      referencedRelation: "documents"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "agent_tasks_parent_task_id_fkey"
      columns: ["parent_task_id"]
isOneToOne: false
      referencedRelation: "agent_tasks"
      referencedColumns: ["id"]
    }
                  ]
                },"ai_usage": {
                  Row: {
                    "agent": string,"client_id": string | null,"created_at": string,"created_by": string | null,"id": string,"input_tokens": number,"model": string,"ok": boolean,"output_tokens": number,"provider": string,"purpose": string,"task_id": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "agent": string,"client_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"input_tokens"?: number,"model": string,"ok"?: boolean,"output_tokens"?: number,"provider": string,"purpose": string,"task_id"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "agent"?: string,"client_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"input_tokens"?: number,"model"?: string,"ok"?: boolean,"output_tokens"?: number,"provider"?: string,"purpose"?: string,"task_id"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ai_usage_client_id_fkey"
      columns: ["client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ai_usage_task_id_fkey"
      columns: ["task_id"]
isOneToOne: false
      referencedRelation: "agent_tasks"
      referencedColumns: ["id"]
    }
                  ]
                },"approvals": {
                  Row: {
                    "client_id": string,"created_at": string,"created_by": string | null,"decided_at": string | null,"decided_by": string | null,"decision_note": string | null,"id": string,"risk": Database["public"]['Enums']["risk_level"],"status": Database["public"]['Enums']["approval_status"],"subject_id": string | null,"subject_type": string,"summary": string,"task_id": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id": string,"created_at"?: string,"created_by"?: string | null,"decided_at"?: string | null,"decided_by"?: string | null,"decision_note"?: string | null,"id"?: string,"risk"?: Database["public"]['Enums']["risk_level"],"status"?: Database["public"]['Enums']["approval_status"],"subject_id"?: string | null,"subject_type": string,"summary": string,"task_id"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "client_id"?: string,"created_at"?: string,"created_by"?: string | null,"decided_at"?: string | null,"decided_by"?: string | null,"decision_note"?: string | null,"id"?: string,"risk"?: Database["public"]['Enums']["risk_level"],"status"?: Database["public"]['Enums']["approval_status"],"subject_id"?: string | null,"subject_type"?: string,"summary"?: string,"task_id"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "approvals_client_id_fkey"
      columns: ["client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "approvals_task_id_fkey"
      columns: ["task_id"]
isOneToOne: false
      referencedRelation: "agent_tasks"
      referencedColumns: ["id"]
    }
                  ]
                },"audit_log": {
                  Row: {
                    "action": string,"actor_id": string | null,"actor_kind": Database["public"]['Enums']["actor_kind"],"client_id": string | null,"detail": NonNullable<Json>,"entity_id": string | null,"entity_type": string,"id": number,"occurred_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"actor_kind": Database["public"]['Enums']["actor_kind"],"client_id"?: string | null,"detail"?: NonNullable<Json>,"entity_id"?: string | null,"entity_type": string,"id"?: never,"occurred_at"?: string
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"actor_kind"?: Database["public"]['Enums']["actor_kind"],"client_id"?: string | null,"detail"?: NonNullable<Json>,"entity_id"?: string | null,"entity_type"?: string,"id"?: never,"occurred_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "audit_log_client_id_fkey"
      columns: ["client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id"]
    }
                  ]
                },"bank_matches": {
                  Row: {
                    "amount_difference_paisa": number,"bank_transaction_id": string,"client_id": string,"confidence": number,"created_at": string,"created_by": string | null,"date_difference_days": number,"id": string,"invoice_id": string | null,"journal_entry_id": string | null,"reasoning": string | null,"settlement_entry_id": string | null,"status": Database["public"]['Enums']["match_status"],"task_id": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_difference_paisa"?: number,"bank_transaction_id": string,"client_id": string,"confidence": number,"created_at"?: string,"created_by"?: string | null,"date_difference_days"?: number,"id"?: string,"invoice_id"?: string | null,"journal_entry_id"?: string | null,"reasoning"?: string | null,"settlement_entry_id"?: string | null,"status"?: Database["public"]['Enums']["match_status"],"task_id"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "amount_difference_paisa"?: number,"bank_transaction_id"?: string,"client_id"?: string,"confidence"?: number,"created_at"?: string,"created_by"?: string | null,"date_difference_days"?: number,"id"?: string,"invoice_id"?: string | null,"journal_entry_id"?: string | null,"reasoning"?: string | null,"settlement_entry_id"?: string | null,"status"?: Database["public"]['Enums']["match_status"],"task_id"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "bank_matches_bank_transaction_id_fkey"
      columns: ["bank_transaction_id"]
isOneToOne: false
      referencedRelation: "bank_transactions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bank_matches_client_id_fkey"
      columns: ["client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bank_matches_invoice_id_fkey"
      columns: ["invoice_id"]
isOneToOne: false
      referencedRelation: "invoices"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bank_matches_journal_entry_id_fkey"
      columns: ["journal_entry_id"]
isOneToOne: false
      referencedRelation: "journal_entries"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bank_matches_settlement_entry_id_fkey"
      columns: ["settlement_entry_id"]
isOneToOne: false
      referencedRelation: "journal_entries"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bank_matches_task_id_fkey"
      columns: ["task_id"]
isOneToOne: false
      referencedRelation: "agent_tasks"
      referencedColumns: ["id"]
    }
                  ]
                },"bank_transactions": {
                  Row: {
                    "amount_paisa": number,"balance_paisa": number | null,"bank_account": string,"client_id": string,"created_at": string,"created_by": string | null,"dedupe_key": string,"description": string,"document_id": string | null,"id": string,"note": string | null,"reference": string | null,"status": Database["public"]['Enums']["bank_txn_status"],"txn_date": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_paisa": number,"balance_paisa"?: number | null,"bank_account"?: string,"client_id": string,"created_at"?: string,"created_by"?: string | null,"dedupe_key": string,"description": string,"document_id"?: string | null,"id"?: string,"note"?: string | null,"reference"?: string | null,"status"?: Database["public"]['Enums']["bank_txn_status"],"txn_date": string,"updated_at"?: string
                  }
                  Update: {
                    "amount_paisa"?: number,"balance_paisa"?: number | null,"bank_account"?: string,"client_id"?: string,"created_at"?: string,"created_by"?: string | null,"dedupe_key"?: string,"description"?: string,"document_id"?: string | null,"id"?: string,"note"?: string | null,"reference"?: string | null,"status"?: Database["public"]['Enums']["bank_txn_status"],"txn_date"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "bank_transactions_client_id_fkey"
      columns: ["client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bank_transactions_document_id_fkey"
      columns: ["document_id"]
isOneToOne: false
      referencedRelation: "documents"
      referencedColumns: ["id"]
    }
                  ]
                },"budgets": {
                  Row: {
                    "account_id": string,"amount_paisa": number,"client_id": string,"created_at": string,"created_by": string | null,"id": string,"month": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"amount_paisa": number,"client_id": string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"month": string,"updated_at"?: string
                  }
                  Update: {
                    "account_id"?: string,"amount_paisa"?: number,"client_id"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"month"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "budgets_account_id_fkey"
      columns: ["account_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "budgets_client_id_fkey"
      columns: ["client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id"]
    }
                  ]
                },"client_members": {
                  Row: {
                    "client_id": string,"created_at": string,"created_by": string | null,"role": Database["public"]['Enums']["client_member_role"],"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id": string,"created_at"?: string,"created_by"?: string | null,"role": Database["public"]['Enums']["client_member_role"],"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "client_id"?: string,"created_at"?: string,"created_by"?: string | null,"role"?: Database["public"]['Enums']["client_member_role"],"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "client_members_client_id_fkey"
      columns: ["client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "client_members_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"clients": {
                  Row: {
                    "base_currency": string,"business_type": string | null,"created_at": string,"created_by": string | null,"fiscal_year_start_month": number,"id": string,"ledger_backend": string,"ledger_site_url": string | null,"legal_name": string | null,"materiality_threshold_paisa": number,"name": string,"ntn": string | null,"service_plan": Database["public"]['Enums']["service_plan"],"status": Database["public"]['Enums']["client_status"],"strn": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "base_currency"?: string,"business_type"?: string | null,"created_at"?: string,"created_by"?: string | null,"fiscal_year_start_month"?: number,"id"?: string,"ledger_backend"?: string,"ledger_site_url"?: string | null,"legal_name"?: string | null,"materiality_threshold_paisa"?: number,"name": string,"ntn"?: string | null,"service_plan"?: Database["public"]['Enums']["service_plan"],"status"?: Database["public"]['Enums']["client_status"],"strn"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "base_currency"?: string,"business_type"?: string | null,"created_at"?: string,"created_by"?: string | null,"fiscal_year_start_month"?: number,"id"?: string,"ledger_backend"?: string,"ledger_site_url"?: string | null,"legal_name"?: string | null,"materiality_threshold_paisa"?: number,"name"?: string,"ntn"?: string | null,"service_plan"?: Database["public"]['Enums']["service_plan"],"status"?: Database["public"]['Enums']["client_status"],"strn"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"compliance_deadlines": {
                  Row: {
                    "client_id": string,"created_at": string,"created_by": string | null,"done_at": string | null,"done_by": string | null,"due_date": string,"id": string,"note": string | null,"rule_code": string | null,"source": string | null,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id": string,"created_at"?: string,"created_by"?: string | null,"done_at"?: string | null,"done_by"?: string | null,"due_date": string,"id"?: string,"note"?: string | null,"rule_code"?: string | null,"source"?: string | null,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "client_id"?: string,"created_at"?: string,"created_by"?: string | null,"done_at"?: string | null,"done_by"?: string | null,"due_date"?: string,"id"?: string,"note"?: string | null,"rule_code"?: string | null,"source"?: string | null,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "compliance_deadlines_client_id_fkey"
      columns: ["client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id"]
    }
                  ]
                },"document_extractions": {
                  Row: {
                    "client_id": string,"created_at": string,"created_by": string | null,"currency": string,"customer_name": string | null,"doc_type": Database["public"]['Enums']["document_type"],"document_id": string,"due_date": string | null,"duplicate_of": string | null,"field_confidence": NonNullable<Json>,"invoice_date": string | null,"invoice_number": string | null,"line_items": NonNullable<Json>,"missing_fields": (string)[],"overall_confidence": number | null,"provider": Database["public"]['Enums']["ai_provider"],"subtotal_paisa": number | null,"task_id": string | null,"tax_paisa": number | null,"total_paisa": number | null,"updated_at": string,"vendor_name": string | null,"vendor_ntn": string | null,"warnings": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id": string,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"customer_name"?: string | null,"doc_type": Database["public"]['Enums']["document_type"],"document_id": string,"due_date"?: string | null,"duplicate_of"?: string | null,"field_confidence"?: NonNullable<Json>,"invoice_date"?: string | null,"invoice_number"?: string | null,"line_items"?: NonNullable<Json>,"missing_fields"?: (string)[],"overall_confidence"?: number | null,"provider": Database["public"]['Enums']["ai_provider"],"subtotal_paisa"?: number | null,"task_id"?: string | null,"tax_paisa"?: number | null,"total_paisa"?: number | null,"updated_at"?: string,"vendor_name"?: string | null,"vendor_ntn"?: string | null,"warnings"?: NonNullable<Json>
                  }
                  Update: {
                    "client_id"?: string,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"customer_name"?: string | null,"doc_type"?: Database["public"]['Enums']["document_type"],"document_id"?: string,"due_date"?: string | null,"duplicate_of"?: string | null,"field_confidence"?: NonNullable<Json>,"invoice_date"?: string | null,"invoice_number"?: string | null,"line_items"?: NonNullable<Json>,"missing_fields"?: (string)[],"overall_confidence"?: number | null,"provider"?: Database["public"]['Enums']["ai_provider"],"subtotal_paisa"?: number | null,"task_id"?: string | null,"tax_paisa"?: number | null,"total_paisa"?: number | null,"updated_at"?: string,"vendor_name"?: string | null,"vendor_ntn"?: string | null,"warnings"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "document_extractions_client_id_fkey"
      columns: ["client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "document_extractions_document_id_fkey"
      columns: ["document_id"]
isOneToOne: true
      referencedRelation: "documents"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "document_extractions_duplicate_of_fkey"
      columns: ["duplicate_of"]
isOneToOne: false
      referencedRelation: "documents"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "document_extractions_task_id_fkey"
      columns: ["task_id"]
isOneToOne: false
      referencedRelation: "agent_tasks"
      referencedColumns: ["id"]
    }
                  ]
                },"documents": {
                  Row: {
                    "client_id": string,"created_at": string,"doc_type": Database["public"]['Enums']["document_type"],"id": string,"mime_type": string,"original_filename": string,"sha256": string,"size_bytes": number,"status": Database["public"]['Enums']["document_status"],"storage_path": string,"updated_at": string,"uploaded_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id": string,"created_at"?: string,"doc_type"?: Database["public"]['Enums']["document_type"],"id"?: string,"mime_type": string,"original_filename": string,"sha256": string,"size_bytes": number,"status"?: Database["public"]['Enums']["document_status"],"storage_path": string,"updated_at"?: string,"uploaded_by"?: string | null
                  }
                  Update: {
                    "client_id"?: string,"created_at"?: string,"doc_type"?: Database["public"]['Enums']["document_type"],"id"?: string,"mime_type"?: string,"original_filename"?: string,"sha256"?: string,"size_bytes"?: number,"status"?: Database["public"]['Enums']["document_status"],"storage_path"?: string,"updated_at"?: string,"uploaded_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "documents_client_id_fkey"
      columns: ["client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id"]
    }
                  ]
                },"invoices": {
                  Row: {
                    "client_id": string,"counterparty": string,"created_at": string,"created_by": string | null,"deleted_at": string | null,"document_id": string | null,"due_date": string,"id": string,"issue_date": string,"journal_entry_id": string | null,"kind": Database["public"]['Enums']["invoice_kind"],"number": string,"paid_paisa": number,"status": Database["public"]['Enums']["invoice_status"],"total_paisa": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id": string,"counterparty": string,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"document_id"?: string | null,"due_date": string,"id"?: string,"issue_date": string,"journal_entry_id"?: string | null,"kind": Database["public"]['Enums']["invoice_kind"],"number": string,"paid_paisa"?: number,"status"?: Database["public"]['Enums']["invoice_status"],"total_paisa": number,"updated_at"?: string
                  }
                  Update: {
                    "client_id"?: string,"counterparty"?: string,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"document_id"?: string | null,"due_date"?: string,"id"?: string,"issue_date"?: string,"journal_entry_id"?: string | null,"kind"?: Database["public"]['Enums']["invoice_kind"],"number"?: string,"paid_paisa"?: number,"status"?: Database["public"]['Enums']["invoice_status"],"total_paisa"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "invoices_client_id_fkey"
      columns: ["client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invoices_document_id_fkey"
      columns: ["document_id"]
isOneToOne: false
      referencedRelation: "documents"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invoices_journal_entry_id_fkey"
      columns: ["journal_entry_id"]
isOneToOne: false
      referencedRelation: "journal_entries"
      referencedColumns: ["id"]
    }
                  ]
                },"journal_entries": {
                  Row: {
                    "client_id": string,"confidence": number | null,"created_at": string,"created_by": string | null,"deleted_at": string | null,"entry_date": string,"flags": NonNullable<Json>,"id": string,"memo": string,"posted_at": string | null,"posted_by": string | null,"reasoning": string | null,"reversal_of": string | null,"source_document_id": string | null,"status": Database["public"]['Enums']["journal_status"],"task_id": string | null,"total_paisa": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id": string,"confidence"?: number | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"entry_date": string,"flags"?: NonNullable<Json>,"id"?: string,"memo": string,"posted_at"?: string | null,"posted_by"?: string | null,"reasoning"?: string | null,"reversal_of"?: string | null,"source_document_id"?: string | null,"status"?: Database["public"]['Enums']["journal_status"],"task_id"?: string | null,"total_paisa"?: number,"updated_at"?: string
                  }
                  Update: {
                    "client_id"?: string,"confidence"?: number | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"entry_date"?: string,"flags"?: NonNullable<Json>,"id"?: string,"memo"?: string,"posted_at"?: string | null,"posted_by"?: string | null,"reasoning"?: string | null,"reversal_of"?: string | null,"source_document_id"?: string | null,"status"?: Database["public"]['Enums']["journal_status"],"task_id"?: string | null,"total_paisa"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "journal_entries_client_id_fkey"
      columns: ["client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "journal_entries_reversal_of_fkey"
      columns: ["reversal_of"]
isOneToOne: false
      referencedRelation: "journal_entries"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "journal_entries_source_document_id_fkey"
      columns: ["source_document_id"]
isOneToOne: false
      referencedRelation: "documents"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "journal_entries_task_id_fkey"
      columns: ["task_id"]
isOneToOne: false
      referencedRelation: "agent_tasks"
      referencedColumns: ["id"]
    }
                  ]
                },"journal_lines": {
                  Row: {
                    "account_id": string,"client_id": string,"created_at": string,"created_by": string | null,"credit_paisa": number,"debit_paisa": number,"description": string | null,"entry_id": string,"id": string,"line_no": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"client_id": string,"created_at"?: string,"created_by"?: string | null,"credit_paisa"?: number,"debit_paisa"?: number,"description"?: string | null,"entry_id": string,"id"?: string,"line_no"?: number,"updated_at"?: string
                  }
                  Update: {
                    "account_id"?: string,"client_id"?: string,"created_at"?: string,"created_by"?: string | null,"credit_paisa"?: number,"debit_paisa"?: number,"description"?: string | null,"entry_id"?: string,"id"?: string,"line_no"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "journal_lines_account_id_fkey"
      columns: ["account_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "journal_lines_client_id_fkey"
      columns: ["client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "journal_lines_entry_id_fkey"
      columns: ["entry_id"]
isOneToOne: false
      referencedRelation: "journal_entries"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"email": string,"firm_role": Database["public"]['Enums']["firm_role"],"full_name": string,"id": string,"is_active": boolean,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"email": string,"firm_role"?: Database["public"]['Enums']["firm_role"],"full_name"?: string,"id": string,"is_active"?: boolean,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"email"?: string,"firm_role"?: Database["public"]['Enums']["firm_role"],"full_name"?: string,"id"?: string,"is_active"?: boolean,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"reminder_drafts": {
                  Row: {
                    "body": string,"channel": string,"client_id": string,"created_at": string,"created_by": string | null,"id": string,"invoice_id": string,"status": Database["public"]['Enums']["draft_status"],"subject": string | null,"task_id": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"channel"?: string,"client_id": string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"invoice_id": string,"status"?: Database["public"]['Enums']["draft_status"],"subject"?: string | null,"task_id"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "body"?: string,"channel"?: string,"client_id"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"invoice_id"?: string,"status"?: Database["public"]['Enums']["draft_status"],"subject"?: string | null,"task_id"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reminder_drafts_client_id_fkey"
      columns: ["client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reminder_drafts_invoice_id_fkey"
      columns: ["invoice_id"]
isOneToOne: false
      referencedRelation: "invoices"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reminder_drafts_task_id_fkey"
      columns: ["task_id"]
isOneToOne: false
      referencedRelation: "agent_tasks"
      referencedColumns: ["id"]
    }
                  ]
                },"reporting_periods": {
                  Row: {
                    "client_id": string,"closed_at": string | null,"closed_by": string | null,"created_at": string,"created_by": string | null,"id": string,"period_end": string,"period_start": string,"status": Database["public"]['Enums']["period_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id": string,"closed_at"?: string | null,"closed_by"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"period_end": string,"period_start": string,"status"?: Database["public"]['Enums']["period_status"],"updated_at"?: string
                  }
                  Update: {
                    "client_id"?: string,"closed_at"?: string | null,"closed_by"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"period_end"?: string,"period_start"?: string,"status"?: Database["public"]['Enums']["period_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reporting_periods_client_id_fkey"
      columns: ["client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id"]
    }
                  ]
                },"tax_return_documents": {
                  Row: {
                    "client_id": string,"created_at": string,"created_by": string | null,"deleted_at": string | null,"file_name": string,"found": NonNullable<Json>,"id": string,"kind": Database["public"]['Enums']["return_document_kind"],"mime_type": string,"return_id": string,"sha256": string,"size_bytes": number,"status": Database["public"]['Enums']["return_document_status"],"storage_path": string,"updated_at": string,"uploaded_by": string,"used_at": string | null,"used_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id": string,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"file_name": string,"found"?: NonNullable<Json>,"id"?: string,"kind": Database["public"]['Enums']["return_document_kind"],"mime_type": string,"return_id": string,"sha256": string,"size_bytes": number,"status"?: Database["public"]['Enums']["return_document_status"],"storage_path": string,"updated_at"?: string,"uploaded_by"?: string,"used_at"?: string | null,"used_by"?: string | null
                  }
                  Update: {
                    "client_id"?: string,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"file_name"?: string,"found"?: NonNullable<Json>,"id"?: string,"kind"?: Database["public"]['Enums']["return_document_kind"],"mime_type"?: string,"return_id"?: string,"sha256"?: string,"size_bytes"?: number,"status"?: Database["public"]['Enums']["return_document_status"],"storage_path"?: string,"updated_at"?: string,"uploaded_by"?: string,"used_at"?: string | null,"used_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "tax_return_documents_client_id_fkey"
      columns: ["client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tax_return_documents_return_id_fkey"
      columns: ["return_id"]
isOneToOne: false
      referencedRelation: "tax_returns"
      referencedColumns: ["id"]
    }
                  ]
                },"tax_returns": {
                  Row: {
                    "approved_at": string | null,"approved_by": string | null,"bank_profit_paisa": number,"client_confirmed_at": string | null,"client_confirmed_by": string | null,"client_confirmed_note": string | null,"client_id": string,"cnic_masked": string | null,"created_at": string,"created_by": string | null,"credits": NonNullable<Json>,"deleted_at": string | null,"filed_at": string | null,"filed_by": string | null,"filed_on": string | null,"id": string,"income_heads": NonNullable<Json>,"iris_reference": string | null,"notes": string | null,"ntn": string | null,"other_income_paisa": number,"personal_expenses_paisa": number | null,"revision_of": string | null,"salary_paisa": number,"status": Database["public"]['Enums']["tax_return_status"],"submitted_by": string | null,"tax_year": number,"taxpayer_kind": Database["public"]['Enums']["taxpayer_kind"],"taxpayer_name": string,"updated_at": string,"wealth_closing_paisa": number | null,"wealth_opening_paisa": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "approved_at"?: string | null,"approved_by"?: string | null,"bank_profit_paisa"?: number,"client_confirmed_at"?: string | null,"client_confirmed_by"?: string | null,"client_confirmed_note"?: string | null,"client_id": string,"cnic_masked"?: string | null,"created_at"?: string,"created_by"?: string | null,"credits"?: NonNullable<Json>,"deleted_at"?: string | null,"filed_at"?: string | null,"filed_by"?: string | null,"filed_on"?: string | null,"id"?: string,"income_heads"?: NonNullable<Json>,"iris_reference"?: string | null,"notes"?: string | null,"ntn"?: string | null,"other_income_paisa"?: number,"personal_expenses_paisa"?: number | null,"revision_of"?: string | null,"salary_paisa"?: number,"status"?: Database["public"]['Enums']["tax_return_status"],"submitted_by"?: string | null,"tax_year": number,"taxpayer_kind"?: Database["public"]['Enums']["taxpayer_kind"],"taxpayer_name": string,"updated_at"?: string,"wealth_closing_paisa"?: number | null,"wealth_opening_paisa"?: number | null
                  }
                  Update: {
                    "approved_at"?: string | null,"approved_by"?: string | null,"bank_profit_paisa"?: number,"client_confirmed_at"?: string | null,"client_confirmed_by"?: string | null,"client_confirmed_note"?: string | null,"client_id"?: string,"cnic_masked"?: string | null,"created_at"?: string,"created_by"?: string | null,"credits"?: NonNullable<Json>,"deleted_at"?: string | null,"filed_at"?: string | null,"filed_by"?: string | null,"filed_on"?: string | null,"id"?: string,"income_heads"?: NonNullable<Json>,"iris_reference"?: string | null,"notes"?: string | null,"ntn"?: string | null,"other_income_paisa"?: number,"personal_expenses_paisa"?: number | null,"revision_of"?: string | null,"salary_paisa"?: number,"status"?: Database["public"]['Enums']["tax_return_status"],"submitted_by"?: string | null,"tax_year"?: number,"taxpayer_kind"?: Database["public"]['Enums']["taxpayer_kind"],"taxpayer_name"?: string,"updated_at"?: string,"wealth_closing_paisa"?: number | null,"wealth_opening_paisa"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "tax_returns_client_id_fkey"
      columns: ["client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tax_returns_revision_of_fkey"
      columns: ["revision_of"]
isOneToOne: false
      referencedRelation: "tax_returns"
      referencedColumns: ["id"]
    }
                  ]
                },"tax_rules": {
                  Row: {
                    "applies_to_account_codes": (string)[],"approved_at": string | null,"approved_by": string | null,"client_id": string | null,"code": string,"created_at": string,"created_by": string | null,"effective_from": string,"effective_to": string | null,"id": string,"name": string,"rate_basis_points": number | null,"source_note": string,"status": Database["public"]['Enums']["rule_status"],"tax_kind": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "applies_to_account_codes"?: (string)[],"approved_at"?: string | null,"approved_by"?: string | null,"client_id"?: string | null,"code": string,"created_at"?: string,"created_by"?: string | null,"effective_from": string,"effective_to"?: string | null,"id"?: string,"name": string,"rate_basis_points"?: number | null,"source_note"?: string,"status"?: Database["public"]['Enums']["rule_status"],"tax_kind": string,"updated_at"?: string
                  }
                  Update: {
                    "applies_to_account_codes"?: (string)[],"approved_at"?: string | null,"approved_by"?: string | null,"client_id"?: string | null,"code"?: string,"created_at"?: string,"created_by"?: string | null,"effective_from"?: string,"effective_to"?: string | null,"id"?: string,"name"?: string,"rate_basis_points"?: number | null,"source_note"?: string,"status"?: Database["public"]['Enums']["rule_status"],"tax_kind"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tax_rules_client_id_fkey"
      columns: ["client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id"]
    }
                  ]
                },"tax_workpapers": {
                  Row: {
                    "client_id": string,"created_at": string,"created_by": string | null,"figures": NonNullable<Json>,"id": string,"missing_documents": NonNullable<Json>,"period_id": string | null,"review_flags": NonNullable<Json>,"status": Database["public"]['Enums']["draft_status"],"task_id": string | null,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id": string,"created_at"?: string,"created_by"?: string | null,"figures"?: NonNullable<Json>,"id"?: string,"missing_documents"?: NonNullable<Json>,"period_id"?: string | null,"review_flags"?: NonNullable<Json>,"status"?: Database["public"]['Enums']["draft_status"],"task_id"?: string | null,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "client_id"?: string,"created_at"?: string,"created_by"?: string | null,"figures"?: NonNullable<Json>,"id"?: string,"missing_documents"?: NonNullable<Json>,"period_id"?: string | null,"review_flags"?: NonNullable<Json>,"status"?: Database["public"]['Enums']["draft_status"],"task_id"?: string | null,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tax_workpapers_client_id_fkey"
      columns: ["client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tax_workpapers_period_id_fkey"
      columns: ["period_id"]
isOneToOne: false
      referencedRelation: "reporting_periods"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tax_workpapers_task_id_fkey"
      columns: ["task_id"]
isOneToOne: false
      referencedRelation: "agent_tasks"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "add_compliance_deadlines":
{ Args: { "p_client_id": string,"p_items": Json }; Returns: number
                           },
"ai_settings_for_worker":
{ Args: Record<PropertyKey, never>; Returns: {
              "api_key": string,"model": string,"provider": string
            }[]
                           },
"ai_settings_status":
{ Args: Record<PropertyKey, never>; Returns: {
              "key_hint": string,"model": string,"provider": string,"updated_at": string
            }[]
                           },
"ai_usage_summary":
{ Args: { "p_from": string,"p_to": string }; Returns: {
              "agent": string,"calls": number,"failed": number,"input_tokens": number,"last_at": string,"model": string,"output_tokens": number,"provider": string,"purpose": string
            }[]
                           },
"approve_tax_rule":
{ Args: { "p_rate_basis_points": number,"p_rule_id": string,"p_source_note": string }; Returns: {
              "applies_to_account_codes": (string)[],
"approved_at": string | null,
"approved_by": string | null,
"client_id": string | null,
"code": string,
"created_at": string,
"created_by": string | null,
"effective_from": string,
"effective_to": string | null,
"id": string,
"name": string,
"rate_basis_points": number | null,
"source_note": string,
"status": Database["public"]['Enums']["rule_status"],
"tax_kind": string,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "tax_rules"
        isOneToOne: true
        isSetofReturn: false
      } },
"claim_agent_task":
{ Args: Record<PropertyKey, never>; Returns: {
              "agent": Database["public"]['Enums']["agent_kind"],
"attempts": number,
"client_id": string,
"confidence": number | null,
"created_at": string,
"created_by": string | null,
"document_id": string | null,
"error": string | null,
"finished_at": string | null,
"id": string,
"input": NonNullable<Json>,
"next_attempt_at": string | null,
"output": Json | null,
"parent_task_id": string | null,
"provider": Database["public"]['Enums']["ai_provider"] | null,
"started_at": string | null,
"status": Database["public"]['Enums']["task_status"],
"updated_at": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "agent_tasks"
        isOneToOne: false
        isSetofReturn: true
      } },
"clear_ai_settings":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"confirm_tax_return":
{ Args: { "p_note"?: string,"p_return_id": string }; Returns: {
              "approved_at": string | null,
"approved_by": string | null,
"bank_profit_paisa": number,
"client_confirmed_at": string | null,
"client_confirmed_by": string | null,
"client_confirmed_note": string | null,
"client_id": string,
"cnic_masked": string | null,
"created_at": string,
"created_by": string | null,
"credits": NonNullable<Json>,
"deleted_at": string | null,
"filed_at": string | null,
"filed_by": string | null,
"filed_on": string | null,
"id": string,
"income_heads": NonNullable<Json>,
"iris_reference": string | null,
"notes": string | null,
"ntn": string | null,
"other_income_paisa": number,
"personal_expenses_paisa": number | null,
"revision_of": string | null,
"salary_paisa": number,
"status": Database["public"]['Enums']["tax_return_status"],
"submitted_by": string | null,
"tax_year": number,
"taxpayer_kind": Database["public"]['Enums']["taxpayer_kind"],
"taxpayer_name": string,
"updated_at": string,
"wealth_closing_paisa": number | null,
"wealth_opening_paisa": number | null
            }
                          SetofOptions: {
        from: "*"
        to: "tax_returns"
        isOneToOne: true
        isSetofReturn: false
      } },
"dashboard_overview":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"decide_approval":
{ Args: { "p_approval_id": string,"p_decision": Database["public"]['Enums']["approval_status"],"p_note"?: string }; Returns: {
              "client_id": string,
"created_at": string,
"created_by": string | null,
"decided_at": string | null,
"decided_by": string | null,
"decision_note": string | null,
"id": string,
"risk": Database["public"]['Enums']["risk_level"],
"status": Database["public"]['Enums']["approval_status"],
"subject_id": string | null,
"subject_type": string,
"summary": string,
"task_id": string | null,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "approvals"
        isOneToOne: true
        isSetofReturn: false
      } },
"discard_tax_return":
{ Args: { "p_return_id": string }; Returns: undefined
                           },
"ledger_monthly":
{ Args: { "p_client_id"?: string,"p_from"?: string,"p_to"?: string }; Returns: {
              "account_code": string,"account_id": string,"account_name": string,"account_type": Database["public"]['Enums']["account_type"],"client_id": string,"credit_paisa": number,"debit_paisa": number,"month": string
            }[]
                           },
"mark_return_documents_used":
{ Args: { "p_document_ids": (string)[],"p_return_id": string }; Returns: number
                           },
"mark_return_filed":
{ Args: { "p_filed_on": string,"p_reference": string,"p_return_id": string }; Returns: {
              "approved_at": string | null,
"approved_by": string | null,
"bank_profit_paisa": number,
"client_confirmed_at": string | null,
"client_confirmed_by": string | null,
"client_confirmed_note": string | null,
"client_id": string,
"cnic_masked": string | null,
"created_at": string,
"created_by": string | null,
"credits": NonNullable<Json>,
"deleted_at": string | null,
"filed_at": string | null,
"filed_by": string | null,
"filed_on": string | null,
"id": string,
"income_heads": NonNullable<Json>,
"iris_reference": string | null,
"notes": string | null,
"ntn": string | null,
"other_income_paisa": number,
"personal_expenses_paisa": number | null,
"revision_of": string | null,
"salary_paisa": number,
"status": Database["public"]['Enums']["tax_return_status"],
"submitted_by": string | null,
"tax_year": number,
"taxpayer_kind": Database["public"]['Enums']["taxpayer_kind"],
"taxpayer_name": string,
"updated_at": string,
"wealth_closing_paisa": number | null,
"wealth_opening_paisa": number | null
            }
                          SetofOptions: {
        from: "*"
        to: "tax_returns"
        isOneToOne: true
        isSetofReturn: false
      } },
"period_close_blockers":
{ Args: { "p_period_id": string }; Returns: {
              "code": string,"item_count": number,"label": string
            }[]
                           },
"remove_return_document":
{ Args: { "p_document_id": string }; Returns: undefined
                           },
"retry_agent_task":
{ Args: { "p_task_id": string }; Returns: {
              "agent": Database["public"]['Enums']["agent_kind"],
"attempts": number,
"client_id": string,
"confidence": number | null,
"created_at": string,
"created_by": string | null,
"document_id": string | null,
"error": string | null,
"finished_at": string | null,
"id": string,
"input": NonNullable<Json>,
"next_attempt_at": string | null,
"output": Json | null,
"parent_task_id": string | null,
"provider": Database["public"]['Enums']["ai_provider"] | null,
"started_at": string | null,
"status": Database["public"]['Enums']["task_status"],
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "agent_tasks"
        isOneToOne: true
        isSetofReturn: false
      } },
"reverse_journal_entry":
{ Args: { "p_entry_id": string,"p_reason": string }; Returns: {
              "client_id": string,
"confidence": number | null,
"created_at": string,
"created_by": string | null,
"deleted_at": string | null,
"entry_date": string,
"flags": NonNullable<Json>,
"id": string,
"memo": string,
"posted_at": string | null,
"posted_by": string | null,
"reasoning": string | null,
"reversal_of": string | null,
"source_document_id": string | null,
"status": Database["public"]['Enums']["journal_status"],
"task_id": string | null,
"total_paisa": number,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "journal_entries"
        isOneToOne: true
        isSetofReturn: false
      } },
"set_ai_settings":
{ Args: { "p_key": string,"p_model": string,"p_provider": string }; Returns: undefined
                           },
"set_budget":
{ Args: { "p_client_id": string,"p_lines": Json,"p_month": string,"p_months": number }; Returns: number
                           },
"set_compliance_deadline_done":
{ Args: { "p_done": boolean,"p_id": string,"p_note"?: string }; Returns: {
              "client_id": string,
"created_at": string,
"created_by": string | null,
"done_at": string | null,
"done_by": string | null,
"due_date": string,
"id": string,
"note": string | null,
"rule_code": string | null,
"source": string | null,
"title": string,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "compliance_deadlines"
        isOneToOne: true
        isSetofReturn: false
      } },
"set_period_status":
{ Args: { "p_note"?: string,"p_period_id": string,"p_status": Database["public"]['Enums']["period_status"] }; Returns: {
              "client_id": string,
"closed_at": string | null,
"closed_by": string | null,
"created_at": string,
"created_by": string | null,
"id": string,
"period_end": string,
"period_start": string,
"status": Database["public"]['Enums']["period_status"],
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "reporting_periods"
        isOneToOne: true
        isSetofReturn: false
      } },
"set_return_status":
{ Args: { "p_note"?: string,"p_return_id": string,"p_status": Database["public"]['Enums']["tax_return_status"] }; Returns: {
              "approved_at": string | null,
"approved_by": string | null,
"bank_profit_paisa": number,
"client_confirmed_at": string | null,
"client_confirmed_by": string | null,
"client_confirmed_note": string | null,
"client_id": string,
"cnic_masked": string | null,
"created_at": string,
"created_by": string | null,
"credits": NonNullable<Json>,
"deleted_at": string | null,
"filed_at": string | null,
"filed_by": string | null,
"filed_on": string | null,
"id": string,
"income_heads": NonNullable<Json>,
"iris_reference": string | null,
"notes": string | null,
"ntn": string | null,
"other_income_paisa": number,
"personal_expenses_paisa": number | null,
"revision_of": string | null,
"salary_paisa": number,
"status": Database["public"]['Enums']["tax_return_status"],
"submitted_by": string | null,
"tax_year": number,
"taxpayer_kind": Database["public"]['Enums']["taxpayer_kind"],
"taxpayer_name": string,
"updated_at": string,
"wealth_closing_paisa": number | null,
"wealth_opening_paisa": number | null
            }
                          SetofOptions: {
        from: "*"
        to: "tax_returns"
        isOneToOne: true
        isSetofReturn: false
      } }
          }
          Enums: {
            "account_type": "asset"|"liability"|"equity"|"income"|"expense","actor_kind": "user"|"agent"|"system","agent_kind": "document_intelligence"|"bookkeeping"|"bank_reconciliation"|"payables_receivables"|"financial_reporting"|"cfo_intelligence"|"tax_preparation"|"audit_evidence"|"orchestrator","ai_provider": "claude"|"sandbox"|"gemini"|"groq"|"openrouter","approval_status": "pending"|"approved"|"rejected","bank_txn_status": "unmatched"|"matched"|"exception"|"ignored","client_member_role": "accountant"|"reviewer"|"client_viewer","client_status": "onboarding"|"active"|"paused"|"archived","document_status": "uploaded"|"processing"|"extracted"|"needs_review"|"approved"|"rejected"|"failed","document_type": "invoice"|"bill"|"receipt"|"bank_statement"|"other"|"unknown","draft_status": "draft"|"approved"|"discarded","event_level": "info"|"warning"|"error","firm_role": "admin"|"staff"|"external","invoice_kind": "receivable"|"payable","invoice_status": "open"|"partially_paid"|"paid"|"void","journal_status": "draft"|"posted"|"rejected"|"reversed","match_status": "proposed"|"confirmed"|"rejected","period_status": "open"|"in_review"|"closed","return_document_kind": "salary_certificate"|"bank_profit_certificate"|"withholding_certificate"|"last_year_wealth_statement"|"bank_statement"|"other","return_document_status": "read"|"not_read"|"used","risk_level": "low"|"medium"|"high","rule_status": "draft"|"approved"|"retired","service_plan": "bookkeeping"|"bookkeeping_tax"|"full_finance","task_status": "queued"|"running"|"awaiting_review"|"succeeded"|"failed"|"cancelled","tax_return_status": "draft"|"in_review"|"approved"|"filed","taxpayer_kind": "individual"|"aop"|"company"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            "account_type": ["asset", "liability", "equity", "income", "expense"],"actor_kind": ["user", "agent", "system"],"agent_kind": ["document_intelligence", "bookkeeping", "bank_reconciliation", "payables_receivables", "financial_reporting", "cfo_intelligence", "tax_preparation", "audit_evidence", "orchestrator"],"ai_provider": ["claude", "sandbox", "gemini", "groq", "openrouter"],"approval_status": ["pending", "approved", "rejected"],"bank_txn_status": ["unmatched", "matched", "exception", "ignored"],"client_member_role": ["accountant", "reviewer", "client_viewer"],"client_status": ["onboarding", "active", "paused", "archived"],"document_status": ["uploaded", "processing", "extracted", "needs_review", "approved", "rejected", "failed"],"document_type": ["invoice", "bill", "receipt", "bank_statement", "other", "unknown"],"draft_status": ["draft", "approved", "discarded"],"event_level": ["info", "warning", "error"],"firm_role": ["admin", "staff", "external"],"invoice_kind": ["receivable", "payable"],"invoice_status": ["open", "partially_paid", "paid", "void"],"journal_status": ["draft", "posted", "rejected", "reversed"],"match_status": ["proposed", "confirmed", "rejected"],"period_status": ["open", "in_review", "closed"],"return_document_kind": ["salary_certificate", "bank_profit_certificate", "withholding_certificate", "last_year_wealth_statement", "bank_statement", "other"],"return_document_status": ["read", "not_read", "used"],"risk_level": ["low", "medium", "high"],"rule_status": ["draft", "approved", "retired"],"service_plan": ["bookkeeping", "bookkeeping_tax", "full_finance"],"task_status": ["queued", "running", "awaiting_review", "succeeded", "failed", "cancelled"],"tax_return_status": ["draft", "in_review", "approved", "filed"],"taxpayer_kind": ["individual", "aop", "company"]
          }
        }
} as const
