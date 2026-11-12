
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
                },"agent_tasks": {
                  Row: {
                    "agent": Database["public"]['Enums']["agent_kind"],"attempts": number,"client_id": string,"confidence": number | null,"created_at": string,"created_by": string | null,"document_id": string | null,"error": string | null,"finished_at": string | null,"id": string,"input": NonNullable<Json>,"output": Json | null,"parent_task_id": string | null,"started_at": string | null,"status": Database["public"]['Enums']["task_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "agent": Database["public"]['Enums']["agent_kind"],"attempts"?: number,"client_id": string,"confidence"?: number | null,"created_at"?: string,"created_by"?: string | null,"document_id"?: string | null,"error"?: string | null,"finished_at"?: string | null,"id"?: string,"input"?: NonNullable<Json>,"output"?: Json | null,"parent_task_id"?: string | null,"started_at"?: string | null,"status"?: Database["public"]['Enums']["task_status"],"updated_at"?: string
                  }
                  Update: {
                    "agent"?: Database["public"]['Enums']["agent_kind"],"attempts"?: number,"client_id"?: string,"confidence"?: number | null,"created_at"?: string,"created_by"?: string | null,"document_id"?: string | null,"error"?: string | null,"finished_at"?: string | null,"id"?: string,"input"?: NonNullable<Json>,"output"?: Json | null,"parent_task_id"?: string | null,"started_at"?: string | null,"status"?: Database["public"]['Enums']["task_status"],"updated_at"?: string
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
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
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
      } }
          }
          Enums: {
            "account_type": "asset"|"liability"|"equity"|"income"|"expense","actor_kind": "user"|"agent"|"system","agent_kind": "document_intelligence"|"bookkeeping"|"bank_reconciliation"|"payables_receivables"|"financial_reporting"|"cfo_intelligence"|"tax_preparation"|"audit_evidence"|"orchestrator","approval_status": "pending"|"approved"|"rejected","client_member_role": "accountant"|"reviewer"|"client_viewer","client_status": "onboarding"|"active"|"paused"|"archived","document_status": "uploaded"|"processing"|"extracted"|"needs_review"|"approved"|"rejected"|"failed","document_type": "invoice"|"bill"|"receipt"|"bank_statement"|"other"|"unknown","firm_role": "admin"|"staff"|"external","period_status": "open"|"in_review"|"closed","risk_level": "low"|"medium"|"high","service_plan": "bookkeeping"|"bookkeeping_tax"|"full_finance","task_status": "queued"|"running"|"awaiting_review"|"succeeded"|"failed"|"cancelled"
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
            "account_type": ["asset", "liability", "equity", "income", "expense"],"actor_kind": ["user", "agent", "system"],"agent_kind": ["document_intelligence", "bookkeeping", "bank_reconciliation", "payables_receivables", "financial_reporting", "cfo_intelligence", "tax_preparation", "audit_evidence", "orchestrator"],"approval_status": ["pending", "approved", "rejected"],"client_member_role": ["accountant", "reviewer", "client_viewer"],"client_status": ["onboarding", "active", "paused", "archived"],"document_status": ["uploaded", "processing", "extracted", "needs_review", "approved", "rejected", "failed"],"document_type": ["invoice", "bill", "receipt", "bank_statement", "other", "unknown"],"firm_role": ["admin", "staff", "external"],"period_status": ["open", "in_review", "closed"],"risk_level": ["low", "medium", "high"],"service_plan": ["bookkeeping", "bookkeeping_tax", "full_finance"],"task_status": ["queued", "running", "awaiting_review", "succeeded", "failed", "cancelled"]
          }
        }
} as const
