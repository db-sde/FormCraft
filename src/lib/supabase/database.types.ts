export type Json =
  string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: {
          extensions?: Json;
          operationName?: string;
          query?: string;
          variables?: Json;
        };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      agencies: {
        Row: {
          created_at: string;
          ended_at: string | null;
          ending_notice_for: string | null;
          extra_slots: number;
          home_workspace_id: string;
          id: string;
          name: string;
          owner_user_id: string;
          status: string;
          support_email: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          ended_at?: string | null;
          ending_notice_for?: string | null;
          extra_slots?: number;
          home_workspace_id: string;
          id?: string;
          name: string;
          owner_user_id: string;
          status?: string;
          support_email?: string | null;
        };
        Update: {
          created_at?: string;
          ended_at?: string | null;
          ending_notice_for?: string | null;
          extra_slots?: number;
          home_workspace_id?: string;
          id?: string;
          name?: string;
          owner_user_id?: string;
          status?: string;
          support_email?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "agencies_home_workspace_id_fkey";
            columns: ["home_workspace_id"];
            isOneToOne: true;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "agencies_owner_user_id_fkey";
            columns: ["owner_user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      agency_member_workspaces: {
        Row: {
          agency_id: string;
          role: string;
          user_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          agency_id: string;
          role: string;
          user_id: string;
          workspace_id: string;
        };
        Update: {
          agency_id?: string;
          role?: string;
          user_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "agency_member_workspaces_agency_id_user_id_fkey";
            columns: ["agency_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "agency_members";
            referencedColumns: ["agency_id", "user_id"];
          },
          {
            foreignKeyName: "agency_member_workspaces_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      agency_members: {
        Row: {
          agency_id: string;
          all_clients: boolean;
          default_workspace_role: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          agency_id: string;
          all_clients?: boolean;
          default_workspace_role?: string;
          user_id: string;
        };
        Update: {
          agency_id?: string;
          all_clients?: boolean;
          default_workspace_role?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "agency_members_agency_id_fkey";
            columns: ["agency_id"];
            isOneToOne: false;
            referencedRelation: "agencies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "agency_members_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      agency_send_usage: {
        Row: {
          agency_id: string;
          day: string;
          sent: number;
        };
        ComputedFields: never;
        Insert: {
          agency_id: string;
          day: string;
          sent?: number;
        };
        Update: {
          agency_id?: string;
          day?: string;
          sent?: number;
        };
        Relationships: [];
      };
      analytics_daily: {
        Row: {
          count: number;
          day: string;
          event_type: string;
          form_id: string;
          is_preview: boolean;
        };
        ComputedFields: never;
        Insert: {
          count: number;
          day: string;
          event_type: string;
          form_id: string;
          is_preview: boolean;
        };
        Update: {
          count?: number;
          day?: string;
          event_type?: string;
          form_id?: string;
          is_preview?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "analytics_daily_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
        ];
      };
      analytics_events: {
        Row: {
          created_at: string;
          event_type: string;
          form_id: string | null;
          id: string;
          is_preview: boolean;
          metadata: Json;
          session_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          event_type: string;
          form_id?: string | null;
          id?: string;
          is_preview?: boolean;
          metadata?: Json;
          session_id?: string | null;
        };
        Update: {
          created_at?: string;
          event_type?: string;
          form_id?: string | null;
          id?: string;
          is_preview?: boolean;
          metadata?: Json;
          session_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "analytics_events_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
        ];
      };
      answer_revisions: {
        Row: {
          created_at: string;
          edited_by: string | null;
          id: number;
          new_value: Json | null;
          previous_value: Json | null;
          question_id: string;
          reason: string;
          request_id: string | null;
          response_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          edited_by?: string | null;
          id?: never;
          new_value?: Json | null;
          previous_value?: Json | null;
          question_id: string;
          reason: string;
          request_id?: string | null;
          response_id: string;
        };
        Update: {
          created_at?: string;
          edited_by?: string | null;
          id?: never;
          new_value?: Json | null;
          previous_value?: Json | null;
          question_id?: string;
          reason?: string;
          request_id?: string | null;
          response_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "answer_revisions_edited_by_fkey";
            columns: ["edited_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "answer_revisions_response_id_fkey";
            columns: ["response_id"];
            isOneToOne: false;
            referencedRelation: "responses";
            referencedColumns: ["id"];
          },
        ];
      };
      answers: {
        Row: {
          id: string;
          question_id: string;
          response_id: string;
          search_text: string | null;
          updated_at: string;
          value: Json;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          question_id: string;
          response_id: string;
          search_text?: never;
          updated_at?: string;
          value: Json;
        };
        Update: {
          id?: string;
          question_id?: string;
          response_id?: string;
          search_text?: never;
          updated_at?: string;
          value?: Json;
        };
        Relationships: [
          {
            foreignKeyName: "answers_response_id_fkey";
            columns: ["response_id"];
            isOneToOne: false;
            referencedRelation: "responses";
            referencedColumns: ["id"];
          },
        ];
      };
      api_keys: {
        Row: {
          created_at: string;
          created_by: string | null;
          id: string;
          key_hash: string;
          last_used_at: string | null;
          name: string;
          prefix: string;
          revoked_at: string | null;
          scopes: string[];
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          key_hash: string;
          last_used_at?: string | null;
          name: string;
          prefix: string;
          revoked_at?: string | null;
          scopes?: string[];
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          key_hash?: string;
          last_used_at?: string | null;
          name?: string;
          prefix?: string;
          revoked_at?: string | null;
          scopes?: string[];
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "api_keys_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "api_keys_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      app_hosts: {
        Row: {
          agency_id: string;
          created_at: string;
          host: string;
          id: string;
          last_checked_at: string | null;
          last_error: string | null;
          status: string;
          verification_token: string;
          verified_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          agency_id: string;
          created_at?: string;
          host: string;
          id?: string;
          last_checked_at?: string | null;
          last_error?: string | null;
          status?: string;
          verification_token: string;
          verified_at?: string | null;
        };
        Update: {
          agency_id?: string;
          created_at?: string;
          host?: string;
          id?: string;
          last_checked_at?: string | null;
          last_error?: string | null;
          status?: string;
          verification_token?: string;
          verified_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "app_hosts_agency_id_fkey";
            columns: ["agency_id"];
            isOneToOne: true;
            referencedRelation: "agencies";
            referencedColumns: ["id"];
          },
        ];
      };
      approval_decisions: {
        Row: {
          approver_email: string;
          approver_name: string | null;
          approver_user_id: string | null;
          comment: string | null;
          comment_shared: boolean;
          created_at: string;
          decided_at: string | null;
          decided_by: string | null;
          flow_version: number;
          id: string;
          last_reminded_at: string | null;
          note: string | null;
          reminders_sent: number;
          response_id: string;
          round: number;
          status: string;
          step_id: string;
          step_position: number;
          token_hash: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          approver_email: string;
          approver_name?: string | null;
          approver_user_id?: string | null;
          comment?: string | null;
          comment_shared?: boolean;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          flow_version: number;
          id?: string;
          last_reminded_at?: string | null;
          note?: string | null;
          reminders_sent?: number;
          response_id: string;
          round?: number;
          status?: string;
          step_id: string;
          step_position: number;
          token_hash?: string | null;
          workspace_id: string;
        };
        Update: {
          approver_email?: string;
          approver_name?: string | null;
          approver_user_id?: string | null;
          comment?: string | null;
          comment_shared?: boolean;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          flow_version?: number;
          id?: string;
          last_reminded_at?: string | null;
          note?: string | null;
          reminders_sent?: number;
          response_id?: string;
          round?: number;
          status?: string;
          step_id?: string;
          step_position?: number;
          token_hash?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "approval_decisions_response_id_fkey";
            columns: ["response_id"];
            isOneToOne: false;
            referencedRelation: "responses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "approval_decisions_step_id_fkey";
            columns: ["step_id"];
            isOneToOne: false;
            referencedRelation: "approval_steps";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "approval_decisions_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      approval_events: {
        Row: {
          actor_id: string | null;
          created_at: string;
          detail: string | null;
          id: string;
          kind: string;
          response_id: string;
          round: number;
          step_position: number | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          actor_id?: string | null;
          created_at?: string;
          detail?: string | null;
          id?: string;
          kind: string;
          response_id: string;
          round?: number;
          step_position?: number | null;
          workspace_id: string;
        };
        Update: {
          actor_id?: string | null;
          created_at?: string;
          detail?: string | null;
          id?: string;
          kind?: string;
          response_id?: string;
          round?: number;
          step_position?: number | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "approval_events_response_id_fkey";
            columns: ["response_id"];
            isOneToOne: false;
            referencedRelation: "responses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "approval_events_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      approval_flows: {
        Row: {
          block_self_approval: boolean;
          changes_email: Json;
          created_at: string;
          created_by: string | null;
          decision_email: Json;
          enabled: boolean;
          form_id: string;
          id: string;
          reminder_first_hours: number;
          reminder_max: number;
          reminder_repeat_hours: number;
          restart_on_changes: string;
          show_approver_names: boolean;
          start_filter: Json | null;
          start_when: string;
          status_page: boolean;
          summary_question_ids: string[];
          timeout_action: string;
          timeout_days: number;
          updated_at: string;
          updated_by: string | null;
          version: number;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          block_self_approval?: boolean;
          changes_email?: Json;
          created_at?: string;
          created_by?: string | null;
          decision_email?: Json;
          enabled?: boolean;
          form_id: string;
          id?: string;
          reminder_first_hours?: number;
          reminder_max?: number;
          reminder_repeat_hours?: number;
          restart_on_changes?: string;
          show_approver_names?: boolean;
          start_filter?: Json | null;
          start_when?: string;
          status_page?: boolean;
          summary_question_ids?: string[];
          timeout_action?: string;
          timeout_days?: number;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
          workspace_id: string;
        };
        Update: {
          block_self_approval?: boolean;
          changes_email?: Json;
          created_at?: string;
          created_by?: string | null;
          decision_email?: Json;
          enabled?: boolean;
          form_id?: string;
          id?: string;
          reminder_first_hours?: number;
          reminder_max?: number;
          reminder_repeat_hours?: number;
          restart_on_changes?: string;
          show_approver_names?: boolean;
          start_filter?: Json | null;
          start_when?: string;
          status_page?: boolean;
          summary_question_ids?: string[];
          timeout_action?: string;
          timeout_days?: number;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "approval_flows_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: true;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "approval_flows_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      approval_steps: {
        Row: {
          approvers: Json;
          backup_email: string | null;
          created_at: string;
          flow_id: string;
          flow_version: number;
          id: string;
          mode: string;
          name: string;
          position: number;
          run_when: Json | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          approvers: Json;
          backup_email?: string | null;
          created_at?: string;
          flow_id: string;
          flow_version: number;
          id?: string;
          mode?: string;
          name: string;
          position: number;
          run_when?: Json | null;
          workspace_id: string;
        };
        Update: {
          approvers?: Json;
          backup_email?: string | null;
          created_at?: string;
          flow_id?: string;
          flow_version?: number;
          id?: string;
          mode?: string;
          name?: string;
          position?: number;
          run_when?: Json | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "approval_steps_flow_id_fkey";
            columns: ["flow_id"];
            isOneToOne: false;
            referencedRelation: "approval_flows";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "approval_steps_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      audit_logs: {
        Row: {
          action: string;
          actor_email: string | null;
          actor_id: string | null;
          actor_type: string;
          created_at: string;
          id: number;
          ip: unknown;
          metadata: Json;
          outcome: string;
          reason: string | null;
          request_id: string | null;
          target_id: string | null;
          target_type: string | null;
          user_agent: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor_email?: string | null;
          actor_id?: string | null;
          actor_type?: string;
          created_at?: string;
          id?: never;
          ip?: unknown;
          metadata?: Json;
          outcome?: string;
          reason?: string | null;
          request_id?: string | null;
          target_id?: string | null;
          target_type?: string | null;
          user_agent?: string | null;
          workspace_id: string;
        };
        Update: {
          action?: string;
          actor_email?: string | null;
          actor_id?: string | null;
          actor_type?: string;
          created_at?: string;
          id?: never;
          ip?: unknown;
          metadata?: Json;
          outcome?: string;
          reason?: string | null;
          request_id?: string | null;
          target_id?: string | null;
          target_type?: string | null;
          user_agent?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "audit_logs_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "audit_logs_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      automation_runs: {
        Row: {
          attempt_group: number;
          automation_id: string;
          automation_version: number;
          call_apps: boolean;
          created_at: string;
          current_step: string | null;
          depth: number;
          ended_at: string | null;
          error: string | null;
          event_id: string;
          id: string;
          is_test: boolean;
          locked_until: string | null;
          response_id: string | null;
          resume_at: string | null;
          status: string;
          steps: Json;
          tester_id: string | null;
          trigger_kind: string;
          waiting_on: Json | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          attempt_group?: number;
          automation_id: string;
          automation_version: number;
          call_apps?: boolean;
          created_at?: string;
          current_step?: string | null;
          depth?: number;
          ended_at?: string | null;
          error?: string | null;
          event_id: string;
          id?: string;
          is_test?: boolean;
          locked_until?: string | null;
          response_id?: string | null;
          resume_at?: string | null;
          status: string;
          steps?: Json;
          tester_id?: string | null;
          trigger_kind: string;
          waiting_on?: Json | null;
          workspace_id: string;
        };
        Update: {
          attempt_group?: number;
          automation_id?: string;
          automation_version?: number;
          call_apps?: boolean;
          created_at?: string;
          current_step?: string | null;
          depth?: number;
          ended_at?: string | null;
          error?: string | null;
          event_id?: string;
          id?: string;
          is_test?: boolean;
          locked_until?: string | null;
          response_id?: string | null;
          resume_at?: string | null;
          status?: string;
          steps?: Json;
          tester_id?: string | null;
          trigger_kind?: string;
          waiting_on?: Json | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "automation_runs_automation_id_fkey";
            columns: ["automation_id"];
            isOneToOne: false;
            referencedRelation: "automations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "automation_runs_response_id_fkey";
            columns: ["response_id"];
            isOneToOne: false;
            referencedRelation: "responses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "automation_runs_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      automation_usage_alerts: {
        Row: {
          level: number;
          period_start: string;
          sent_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          level: number;
          period_start: string;
          sent_at?: string;
          workspace_id: string;
        };
        Update: {
          level?: number;
          period_start?: string;
          sent_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "automation_usage_alerts_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      automations: {
        Row: {
          consecutive_failures: number;
          created_at: string;
          created_by: string | null;
          definition: Json;
          enabled: boolean;
          form_id: string;
          id: string;
          last_failure_email_at: string | null;
          last_scheduled_at: string | null;
          name: string;
          next_run_at: string | null;
          paused_reason: string | null;
          trigger: Json;
          updated_at: string;
          version: number;
          versions: Json;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          consecutive_failures?: number;
          created_at?: string;
          created_by?: string | null;
          definition: Json;
          enabled?: boolean;
          form_id: string;
          id?: string;
          last_failure_email_at?: string | null;
          last_scheduled_at?: string | null;
          name: string;
          next_run_at?: string | null;
          paused_reason?: string | null;
          trigger: Json;
          updated_at?: string;
          version?: number;
          versions?: Json;
          workspace_id: string;
        };
        Update: {
          consecutive_failures?: number;
          created_at?: string;
          created_by?: string | null;
          definition?: Json;
          enabled?: boolean;
          form_id?: string;
          id?: string;
          last_failure_email_at?: string | null;
          last_scheduled_at?: string | null;
          name?: string;
          next_run_at?: string | null;
          paused_reason?: string | null;
          trigger?: Json;
          updated_at?: string;
          version?: number;
          versions?: Json;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "automations_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "automations_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      billing_subscriptions: {
        Row: {
          billing_interval: string;
          cancel_at_period_end: boolean;
          created_at: string;
          currency: string;
          current_period_end: string | null;
          id: string;
          plan_id: string;
          provider: string;
          provider_customer_id: string | null;
          provider_subscription_id: string;
          status: string;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          billing_interval: string;
          cancel_at_period_end?: boolean;
          created_at?: string;
          currency: string;
          current_period_end?: string | null;
          id?: string;
          plan_id: string;
          provider: string;
          provider_customer_id?: string | null;
          provider_subscription_id: string;
          status: string;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          billing_interval?: string;
          cancel_at_period_end?: boolean;
          created_at?: string;
          currency?: string;
          current_period_end?: string | null;
          id?: string;
          plan_id?: string;
          provider?: string;
          provider_customer_id?: string | null;
          provider_subscription_id?: string;
          status?: string;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "billing_subscriptions_plan_id_fkey";
            columns: ["plan_id"];
            isOneToOne: false;
            referencedRelation: "plans";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "billing_subscriptions_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      blocked_repeats: {
        Row: {
          created_at: string;
          form_id: string;
          id: string;
          masked: string | null;
          method: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          form_id: string;
          id?: string;
          masked?: string | null;
          method: string;
        };
        Update: {
          created_at?: string;
          form_id?: string;
          id?: string;
          masked?: string | null;
          method?: string;
        };
        Relationships: [
          {
            foreignKeyName: "blocked_repeats_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
        ];
      };
      booking_hosts: {
        Row: {
          added_at: string;
          booking_type_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          added_at?: string;
          booking_type_id: string;
          user_id: string;
        };
        Update: {
          added_at?: string;
          booking_type_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "booking_hosts_booking_type_id_fkey";
            columns: ["booking_type_id"];
            isOneToOne: false;
            referencedRelation: "booking_types";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "booking_hosts_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      booking_types: {
        Row: {
          archived_at: string | null;
          blocked_dates: string[];
          buffer_after_minutes: number;
          buffer_before_minutes: number;
          created_at: string;
          created_by: string | null;
          duration_minutes: number;
          id: string;
          interval_minutes: number | null;
          location: string | null;
          max_days_ahead: number;
          min_notice_minutes: number;
          name: string;
          other_durations: number[];
          reminders: boolean;
          time_zone: string;
          updated_at: string;
          weekly: Json;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          archived_at?: string | null;
          blocked_dates?: string[];
          buffer_after_minutes?: number;
          buffer_before_minutes?: number;
          created_at?: string;
          created_by?: string | null;
          duration_minutes: number;
          id?: string;
          interval_minutes?: number | null;
          location?: string | null;
          max_days_ahead?: number;
          min_notice_minutes?: number;
          name: string;
          other_durations?: number[];
          reminders?: boolean;
          time_zone: string;
          updated_at?: string;
          weekly?: Json;
          workspace_id: string;
        };
        Update: {
          archived_at?: string | null;
          blocked_dates?: string[];
          buffer_after_minutes?: number;
          buffer_before_minutes?: number;
          created_at?: string;
          created_by?: string | null;
          duration_minutes?: number;
          id?: string;
          interval_minutes?: number | null;
          location?: string | null;
          max_days_ahead?: number;
          min_notice_minutes?: number;
          name?: string;
          other_durations?: number[];
          reminders?: boolean;
          time_zone?: string;
          updated_at?: string;
          weekly?: Json;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "booking_types_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "booking_types_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      bookings: {
        Row: {
          attendee_email: string | null;
          attendee_name: string | null;
          attendee_time_zone: string | null;
          blocked: unknown;
          booking_type_id: string;
          cancelled_at: string | null;
          cancelled_by: string | null;
          confirmed_at: string | null;
          created_at: string;
          ends_at: string;
          form_id: string | null;
          host_id: string;
          id: string;
          manage_token_hash: string;
          reminder_sent_at: string | null;
          rescheduled_from: string | null;
          response_id: string | null;
          starts_at: string;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          attendee_email?: string | null;
          attendee_name?: string | null;
          attendee_time_zone?: string | null;
          blocked: unknown;
          booking_type_id: string;
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          confirmed_at?: string | null;
          created_at?: string;
          ends_at: string;
          form_id?: string | null;
          host_id: string;
          id?: string;
          manage_token_hash: string;
          reminder_sent_at?: string | null;
          rescheduled_from?: string | null;
          response_id?: string | null;
          starts_at: string;
          status?: string;
        };
        Update: {
          attendee_email?: string | null;
          attendee_name?: string | null;
          attendee_time_zone?: string | null;
          blocked?: unknown;
          booking_type_id?: string;
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          confirmed_at?: string | null;
          created_at?: string;
          ends_at?: string;
          form_id?: string | null;
          host_id?: string;
          id?: string;
          manage_token_hash?: string;
          reminder_sent_at?: string | null;
          rescheduled_from?: string | null;
          response_id?: string | null;
          starts_at?: string;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "bookings_booking_type_id_fkey";
            columns: ["booking_type_id"];
            isOneToOne: false;
            referencedRelation: "booking_types";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bookings_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bookings_host_id_fkey";
            columns: ["host_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bookings_rescheduled_from_fkey";
            columns: ["rescheduled_from"];
            isOneToOne: false;
            referencedRelation: "bookings";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bookings_response_id_fkey";
            columns: ["response_id"];
            isOneToOne: false;
            referencedRelation: "responses";
            referencedColumns: ["id"];
          },
        ];
      };
      brand_item_shares: {
        Row: {
          brand_item_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          brand_item_id: string;
          workspace_id: string;
        };
        Update: {
          brand_item_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "brand_item_shares_brand_item_id_fkey";
            columns: ["brand_item_id"];
            isOneToOne: false;
            referencedRelation: "brand_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "brand_item_shares_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      brand_items: {
        Row: {
          agency_id: string;
          created_at: string;
          created_by: string | null;
          id: string;
          kind: string;
          ref_id: string;
          share_scope: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          agency_id: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          kind: string;
          ref_id: string;
          share_scope?: string;
          updated_at?: string;
        };
        Update: {
          agency_id?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          kind?: string;
          ref_id?: string;
          share_scope?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "brand_items_agency_id_fkey";
            columns: ["agency_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "brand_items_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      brand_themes: {
        Row: {
          created_at: string;
          created_by: string | null;
          id: string;
          name: string;
          theme: Json;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          name: string;
          theme: Json;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          name?: string;
          theme?: Json;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "brand_themes_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "brand_themes_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      chat_messages: {
        Row: {
          body: string;
          created_at: string;
          extracted: Json | null;
          role: string;
          seq: number;
          session_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          body: string;
          created_at?: string;
          extracted?: Json | null;
          role: string;
          seq: number;
          session_id: string;
          workspace_id: string;
        };
        Update: {
          body?: string;
          created_at?: string;
          extracted?: Json | null;
          role?: string;
          seq?: number;
          session_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "chat_messages_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: false;
            referencedRelation: "chat_sessions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "chat_messages_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      chat_sessions: {
        Row: {
          busy_until: string | null;
          classic_reason: string | null;
          created_at: string;
          created_by: string | null;
          credits_used: number;
          form_id: string;
          form_version_id: string | null;
          id: string;
          is_test: boolean;
          replies: number;
          response_id: string | null;
          state: Json;
          status: string;
          switched_to_classic: boolean;
          token_hash: string;
          turn_id: string | null;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          busy_until?: string | null;
          classic_reason?: string | null;
          created_at?: string;
          created_by?: string | null;
          credits_used?: number;
          form_id: string;
          form_version_id?: string | null;
          id?: string;
          is_test?: boolean;
          replies?: number;
          response_id?: string | null;
          state?: Json;
          status?: string;
          switched_to_classic?: boolean;
          token_hash: string;
          turn_id?: string | null;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          busy_until?: string | null;
          classic_reason?: string | null;
          created_at?: string;
          created_by?: string | null;
          credits_used?: number;
          form_id?: string;
          form_version_id?: string | null;
          id?: string;
          is_test?: boolean;
          replies?: number;
          response_id?: string | null;
          state?: Json;
          status?: string;
          switched_to_classic?: boolean;
          token_hash?: string;
          turn_id?: string | null;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "chat_sessions_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "chat_sessions_form_version_id_fkey";
            columns: ["form_version_id"];
            isOneToOne: false;
            referencedRelation: "form_versions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "chat_sessions_response_id_fkey";
            columns: ["response_id"];
            isOneToOne: false;
            referencedRelation: "responses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "chat_sessions_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      choice_list_items: {
        Row: {
          id: number;
          label: string;
          level: number;
          list_id: string;
          parent_path: string[];
          position: number;
          value: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          id?: never;
          label: string;
          level: number;
          list_id: string;
          parent_path: string[];
          position: number;
          value: string;
          workspace_id: string;
        };
        Update: {
          id?: never;
          label?: string;
          level?: number;
          list_id?: string;
          parent_path?: string[];
          position?: number;
          value?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "choice_list_items_list_id_fkey";
            columns: ["list_id"];
            isOneToOne: false;
            referencedRelation: "choice_lists";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "choice_list_items_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      choice_lists: {
        Row: {
          columns: Json | null;
          connection_id: string | null;
          copied_from: string | null;
          created_at: string;
          created_by: string | null;
          failing_since: string | null;
          id: string;
          item_count: number;
          last_error: string | null;
          levels: string[];
          locator: Json | null;
          name: string;
          next_refresh_at: string | null;
          paused: boolean;
          refreshed_at: string | null;
          source: string;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          columns?: Json | null;
          connection_id?: string | null;
          copied_from?: string | null;
          created_at?: string;
          created_by?: string | null;
          failing_since?: string | null;
          id?: string;
          item_count?: number;
          last_error?: string | null;
          levels: string[];
          locator?: Json | null;
          name: string;
          next_refresh_at?: string | null;
          paused?: boolean;
          refreshed_at?: string | null;
          source: string;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          columns?: Json | null;
          connection_id?: string | null;
          copied_from?: string | null;
          created_at?: string;
          created_by?: string | null;
          failing_since?: string | null;
          id?: string;
          item_count?: number;
          last_error?: string | null;
          levels?: string[];
          locator?: Json | null;
          name?: string;
          next_refresh_at?: string | null;
          paused?: boolean;
          refreshed_at?: string | null;
          source?: string;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "choice_lists_connection_id_fkey";
            columns: ["connection_id"];
            isOneToOne: false;
            referencedRelation: "connector_connections";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "choice_lists_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      choice_source_options: {
        Row: {
          form_id: string;
          label: string;
          option_id: string;
          question_id: string;
          seen_at: string;
          value: string;
        };
        ComputedFields: never;
        Insert: {
          form_id: string;
          label: string;
          option_id: string;
          question_id: string;
          seen_at?: string;
          value: string;
        };
        Update: {
          form_id?: string;
          label?: string;
          option_id?: string;
          question_id?: string;
          seen_at?: string;
          value?: string;
        };
        Relationships: [
          {
            foreignKeyName: "choice_source_options_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
        ];
      };
      choice_sources: {
        Row: {
          connection_id: string | null;
          created_at: string;
          failing_since: string | null;
          failure_emailed_at: string | null;
          form_id: string;
          id: string;
          last_error: string | null;
          locator: Json;
          mapping: Json;
          next_refresh_at: string;
          option_count: number;
          paused: boolean;
          provider: string;
          question_id: string;
          refresh: string;
          refreshed_at: string | null;
          skipped_duplicates: number;
          snapshot: Json | null;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          connection_id?: string | null;
          created_at?: string;
          failing_since?: string | null;
          failure_emailed_at?: string | null;
          form_id: string;
          id?: string;
          last_error?: string | null;
          locator: Json;
          mapping: Json;
          next_refresh_at?: string;
          option_count?: number;
          paused?: boolean;
          provider: string;
          question_id: string;
          refresh?: string;
          refreshed_at?: string | null;
          skipped_duplicates?: number;
          snapshot?: Json | null;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          connection_id?: string | null;
          created_at?: string;
          failing_since?: string | null;
          failure_emailed_at?: string | null;
          form_id?: string;
          id?: string;
          last_error?: string | null;
          locator?: Json;
          mapping?: Json;
          next_refresh_at?: string;
          option_count?: number;
          paused?: boolean;
          provider?: string;
          question_id?: string;
          refresh?: string;
          refreshed_at?: string | null;
          skipped_duplicates?: number;
          snapshot?: Json | null;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "choice_sources_connection_id_fkey";
            columns: ["connection_id"];
            isOneToOne: false;
            referencedRelation: "connector_connections";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "choice_sources_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "choice_sources_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      confirmation_email_log: {
        Row: {
          created_at: string;
          error: string | null;
          form_id: string;
          response_id: string;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          error?: string | null;
          form_id: string;
          response_id: string;
          status: string;
        };
        Update: {
          created_at?: string;
          error?: string | null;
          form_id?: string;
          response_id?: string;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "confirmation_email_log_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "confirmation_email_log_response_id_fkey";
            columns: ["response_id"];
            isOneToOne: true;
            referencedRelation: "responses";
            referencedColumns: ["id"];
          },
        ];
      };
      confirmation_emails: {
        Row: {
          body: string;
          cta_label: string | null;
          cta_url: string | null;
          enabled: boolean;
          form_id: string;
          recipient_question_id: string | null;
          subject: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          body?: string;
          cta_label?: string | null;
          cta_url?: string | null;
          enabled?: boolean;
          form_id: string;
          recipient_question_id?: string | null;
          subject?: string;
          updated_at?: string;
        };
        Update: {
          body?: string;
          cta_label?: string | null;
          cta_url?: string | null;
          enabled?: boolean;
          form_id?: string;
          recipient_question_id?: string | null;
          subject?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "confirmation_emails_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: true;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
        ];
      };
      connector_connections: {
        Row: {
          alerted_at: string | null;
          broken_at: string | null;
          created_at: string;
          created_by: string | null;
          encrypted: Json;
          id: string;
          label: string | null;
          provider: string;
          settings: Json;
          status: string;
          updated_at: string;
          user_id: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          alerted_at?: string | null;
          broken_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          encrypted: Json;
          id?: string;
          label?: string | null;
          provider: string;
          settings?: Json;
          status?: string;
          updated_at?: string;
          user_id?: string | null;
          workspace_id: string;
        };
        Update: {
          alerted_at?: string | null;
          broken_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          encrypted?: Json;
          id?: string;
          label?: string | null;
          provider?: string;
          settings?: Json;
          status?: string;
          updated_at?: string;
          user_id?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "connector_connections_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "connector_connections_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "connector_connections_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      connector_jobs: {
        Row: {
          action: string;
          attempt_count: number;
          booking_id: string | null;
          connection_id: string | null;
          created_at: string;
          duration_ms: number | null;
          event: string;
          held_reason: string | null;
          id: string;
          idempotency_key: string;
          last_attempt_at: string | null;
          last_code: number | null;
          last_error: string | null;
          link_id: string | null;
          next_attempt_at: string;
          payload: Json;
          provider: string;
          request_summary: Json | null;
          response_id: string | null;
          result: Json | null;
          status: string;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          attempt_count?: number;
          booking_id?: string | null;
          connection_id?: string | null;
          created_at?: string;
          duration_ms?: number | null;
          event?: string;
          held_reason?: string | null;
          id?: string;
          idempotency_key: string;
          last_attempt_at?: string | null;
          last_code?: number | null;
          last_error?: string | null;
          link_id?: string | null;
          next_attempt_at?: string;
          payload?: Json;
          provider: string;
          request_summary?: Json | null;
          response_id?: string | null;
          result?: Json | null;
          status?: string;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          action?: string;
          attempt_count?: number;
          booking_id?: string | null;
          connection_id?: string | null;
          created_at?: string;
          duration_ms?: number | null;
          event?: string;
          held_reason?: string | null;
          id?: string;
          idempotency_key?: string;
          last_attempt_at?: string | null;
          last_code?: number | null;
          last_error?: string | null;
          link_id?: string | null;
          next_attempt_at?: string;
          payload?: Json;
          provider?: string;
          request_summary?: Json | null;
          response_id?: string | null;
          result?: Json | null;
          status?: string;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "connector_jobs_booking_id_fkey";
            columns: ["booking_id"];
            isOneToOne: false;
            referencedRelation: "bookings";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "connector_jobs_connection_id_fkey";
            columns: ["connection_id"];
            isOneToOne: false;
            referencedRelation: "connector_connections";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "connector_jobs_link_id_fkey";
            columns: ["link_id"];
            isOneToOne: false;
            referencedRelation: "connector_links";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "connector_jobs_response_id_fkey";
            columns: ["response_id"];
            isOneToOne: false;
            referencedRelation: "responses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "connector_jobs_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      connector_links: {
        Row: {
          condition: Json | null;
          consecutive_failures: number;
          created_at: string;
          created_by: string | null;
          enabled: boolean;
          events: string[];
          form_id: string;
          id: string;
          mapping: Json;
          paused_at: string | null;
          paused_reason: string | null;
          provider: string;
          settings: Json;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          condition?: Json | null;
          consecutive_failures?: number;
          created_at?: string;
          created_by?: string | null;
          enabled?: boolean;
          events?: string[];
          form_id: string;
          id?: string;
          mapping?: Json;
          paused_at?: string | null;
          paused_reason?: string | null;
          provider: string;
          settings?: Json;
          updated_at?: string;
        };
        Update: {
          condition?: Json | null;
          consecutive_failures?: number;
          created_at?: string;
          created_by?: string | null;
          enabled?: boolean;
          events?: string[];
          form_id?: string;
          id?: string;
          mapping?: Json;
          paused_at?: string | null;
          paused_reason?: string | null;
          provider?: string;
          settings?: Json;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "connector_links_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "connector_links_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
        ];
      };
      consent_certificates: {
        Row: {
          body: Json;
          content_hash: string;
          created_at: string;
          id: string;
          response_id: string;
          signature: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          body: Json;
          content_hash: string;
          created_at?: string;
          id: string;
          response_id: string;
          signature: string;
          workspace_id: string;
        };
        Update: {
          body?: Json;
          content_hash?: string;
          created_at?: string;
          id?: string;
          response_id?: string;
          signature?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "consent_certificates_response_id_fkey";
            columns: ["response_id"];
            isOneToOne: true;
            referencedRelation: "responses";
            referencedColumns: ["id"];
          },
        ];
      };
      contact_list_members: {
        Row: {
          contact_id: string;
          list_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          contact_id: string;
          list_id: string;
          workspace_id: string;
        };
        Update: {
          contact_id?: string;
          list_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "contact_list_members_contact_id_fkey";
            columns: ["contact_id"];
            isOneToOne: false;
            referencedRelation: "contacts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "contact_list_members_list_id_fkey";
            columns: ["list_id"];
            isOneToOne: false;
            referencedRelation: "contact_lists";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "contact_list_members_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      contact_lists: {
        Row: {
          created_at: string;
          created_by: string | null;
          field_names: string[];
          id: string;
          last_error: string | null;
          last_synced_at: string | null;
          name: string;
          source: string;
          source_ref: Json | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          field_names?: string[];
          id?: string;
          last_error?: string | null;
          last_synced_at?: string | null;
          name: string;
          source: string;
          source_ref?: Json | null;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          field_names?: string[];
          id?: string;
          last_error?: string | null;
          last_synced_at?: string | null;
          name?: string;
          source?: string;
          source_ref?: Json | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "contact_lists_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      contacts: {
        Row: {
          created_at: string;
          edited: string[];
          email: string;
          fields: Json;
          first_name: string | null;
          id: string;
          last_name: string | null;
          status: string;
          status_at: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          edited?: string[];
          email: string;
          fields?: Json;
          first_name?: string | null;
          id?: string;
          last_name?: string | null;
          status?: string;
          status_at?: string | null;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          edited?: string[];
          email?: string;
          fields?: Json;
          first_name?: string | null;
          id?: string;
          last_name?: string | null;
          status?: string;
          status_at?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "contacts_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      coupons: {
        Row: {
          active: boolean;
          amount_off: number | null;
          code: string;
          created_at: string;
          created_by: string | null;
          expires_at: string | null;
          form_id: string;
          id: string;
          kind: string;
          max_uses: number | null;
          percent_off: number | null;
          uses: number;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          amount_off?: number | null;
          code: string;
          created_at?: string;
          created_by?: string | null;
          expires_at?: string | null;
          form_id: string;
          id?: string;
          kind: string;
          max_uses?: number | null;
          percent_off?: number | null;
          uses?: number;
        };
        Update: {
          active?: boolean;
          amount_off?: number | null;
          code?: string;
          created_at?: string;
          created_by?: string | null;
          expires_at?: string | null;
          form_id?: string;
          id?: string;
          kind?: string;
          max_uses?: number | null;
          percent_off?: number | null;
          uses?: number;
        };
        Relationships: [
          {
            foreignKeyName: "coupons_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "coupons_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
        ];
      };
      custom_code_flags: {
        Row: {
          block_id: string | null;
          created_at: string;
          excerpt: string;
          form_id: string | null;
          id: string;
          part: string;
          pattern: string;
          review_note: string | null;
          reviewed_at: string | null;
          reviewed_by: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          block_id?: string | null;
          created_at?: string;
          excerpt: string;
          form_id?: string | null;
          id?: string;
          part: string;
          pattern: string;
          review_note?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          workspace_id: string;
        };
        Update: {
          block_id?: string | null;
          created_at?: string;
          excerpt?: string;
          form_id?: string | null;
          id?: string;
          part?: string;
          pattern?: string;
          review_note?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "custom_code_flags_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "custom_code_flags_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      custom_domains: {
        Row: {
          created_at: string;
          default_form_id: string | null;
          hostname: string;
          id: string;
          last_checked_at: string | null;
          last_error: string | null;
          status: string;
          verification_token: string;
          verified_at: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          default_form_id?: string | null;
          hostname: string;
          id?: string;
          last_checked_at?: string | null;
          last_error?: string | null;
          status?: string;
          verification_token: string;
          verified_at?: string | null;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          default_form_id?: string | null;
          hostname?: string;
          id?: string;
          last_checked_at?: string | null;
          last_error?: string | null;
          status?: string;
          verification_token?: string;
          verified_at?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "custom_domains_default_form_id_fkey";
            columns: ["default_form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "custom_domains_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      document_templates: {
        Row: {
          created_at: string;
          created_by: string | null;
          docx_name: string | null;
          docx_path: string | null;
          form_id: string;
          html: string | null;
          id: string;
          kind: string;
          missing_notified: string[];
          name: string;
          page: Json;
          settings: Json;
          tags_used: string[];
          updated_at: string;
          updated_by: string | null;
          version: number;
          warnings: Json;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          docx_name?: string | null;
          docx_path?: string | null;
          form_id: string;
          html?: string | null;
          id?: string;
          kind: string;
          missing_notified?: string[];
          name: string;
          page?: Json;
          settings?: Json;
          tags_used?: string[];
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
          warnings?: Json;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          docx_name?: string | null;
          docx_path?: string | null;
          form_id?: string;
          html?: string | null;
          id?: string;
          kind?: string;
          missing_notified?: string[];
          name?: string;
          page?: Json;
          settings?: Json;
          tags_used?: string[];
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
          warnings?: Json;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "document_templates_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "document_templates_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      email_domain_checks: {
        Row: {
          accepts_mail: boolean;
          checked_at: string;
          domain: string;
        };
        ComputedFields: never;
        Insert: {
          accepts_mail: boolean;
          checked_at?: string;
          domain: string;
        };
        Update: {
          accepts_mail?: boolean;
          checked_at?: string;
          domain?: string;
        };
        Relationships: [];
      };
      email_domain_days: {
        Row: {
          bounced: number;
          complained: number;
          day: string;
          delivered: number;
          domain_id: string;
        };
        ComputedFields: never;
        Insert: {
          bounced?: number;
          complained?: number;
          day: string;
          delivered?: number;
          domain_id: string;
        };
        Update: {
          bounced?: number;
          complained?: number;
          day?: string;
          delivered?: number;
          domain_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "email_domain_days_domain_id_fkey";
            columns: ["domain_id"];
            isOneToOne: false;
            referencedRelation: "email_domains";
            referencedColumns: ["id"];
          },
        ];
      };
      email_domain_lists: {
        Row: {
          domain: string;
          kind: string;
          source: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          domain: string;
          kind: string;
          source: string;
          updated_at?: string;
        };
        Update: {
          domain?: string;
          kind?: string;
          source?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      email_domains: {
        Row: {
          agency_id: string;
          created_at: string;
          domain: string;
          from_local: string;
          id: string;
          last_checked_at: string | null;
          last_error: string | null;
          next_check_at: string;
          paused_at: string | null;
          paused_reason: string | null;
          records: Json;
          resend_domain_id: string;
          status: string;
          verified_at: string | null;
          workspace_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          agency_id: string;
          created_at?: string;
          domain: string;
          from_local?: string;
          id?: string;
          last_checked_at?: string | null;
          last_error?: string | null;
          next_check_at?: string;
          paused_at?: string | null;
          paused_reason?: string | null;
          records?: Json;
          resend_domain_id: string;
          status?: string;
          verified_at?: string | null;
          workspace_id?: string | null;
        };
        Update: {
          agency_id?: string;
          created_at?: string;
          domain?: string;
          from_local?: string;
          id?: string;
          last_checked_at?: string | null;
          last_error?: string | null;
          next_check_at?: string;
          paused_at?: string | null;
          paused_reason?: string | null;
          records?: Json;
          resend_domain_id?: string;
          status?: string;
          verified_at?: string | null;
          workspace_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "email_domains_agency_id_fkey";
            columns: ["agency_id"];
            isOneToOne: false;
            referencedRelation: "agencies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "email_domains_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      email_suppressions: {
        Row: {
          created_at: string;
          email: string;
          provider_message_id: string | null;
          reason: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          email: string;
          provider_message_id?: string | null;
          reason: string;
        };
        Update: {
          created_at?: string;
          email?: string;
          provider_message_id?: string | null;
          reason?: string;
        };
        Relationships: [];
      };
      email_template_versions: {
        Row: {
          created_at: string;
          form_version_id: string;
          id: string;
          snapshot: Json;
          template_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          form_version_id: string;
          id?: string;
          snapshot: Json;
          template_id: string;
        };
        Update: {
          created_at?: string;
          form_version_id?: string;
          id?: string;
          snapshot?: Json;
          template_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "email_template_versions_form_version_id_fkey";
            columns: ["form_version_id"];
            isOneToOne: false;
            referencedRelation: "form_versions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "email_template_versions_template_id_fkey";
            columns: ["template_id"];
            isOneToOne: false;
            referencedRelation: "email_templates";
            referencedColumns: ["id"];
          },
        ];
      };
      email_templates: {
        Row: {
          body: Json;
          booking_type_id: string | null;
          created_at: string;
          form_id: string | null;
          id: string;
          kind: string;
          name: string | null;
          preheader: string | null;
          rendered_html_cache: string | null;
          reply_to: Json;
          rule_id: string | null;
          sender_name: string | null;
          subject: string;
          updated_at: string;
          updated_by: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          body: Json;
          booking_type_id?: string | null;
          created_at?: string;
          form_id?: string | null;
          id?: string;
          kind: string;
          name?: string | null;
          preheader?: string | null;
          rendered_html_cache?: string | null;
          reply_to?: Json;
          rule_id?: string | null;
          sender_name?: string | null;
          subject: string;
          updated_at?: string;
          updated_by?: string | null;
          workspace_id: string;
        };
        Update: {
          body?: Json;
          booking_type_id?: string | null;
          created_at?: string;
          form_id?: string | null;
          id?: string;
          kind?: string;
          name?: string | null;
          preheader?: string | null;
          rendered_html_cache?: string | null;
          reply_to?: Json;
          rule_id?: string | null;
          sender_name?: string | null;
          subject?: string;
          updated_at?: string;
          updated_by?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "email_templates_booking_type_id_fkey";
            columns: ["booking_type_id"];
            isOneToOne: false;
            referencedRelation: "booking_types";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "email_templates_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "email_templates_rule_id_fkey";
            columns: ["rule_id"];
            isOneToOne: false;
            referencedRelation: "notification_rules";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "email_templates_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "email_templates_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      email_verifications: {
        Row: {
          attempts: number;
          code_hash: string;
          created_at: string;
          email: string;
          expires_at: string;
          id: string;
          last_sent_at: string;
          question_id: string;
          response_id: string;
          sends: number;
          verified_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          code_hash: string;
          created_at?: string;
          email: string;
          expires_at: string;
          id?: string;
          last_sent_at?: string;
          question_id: string;
          response_id: string;
          sends?: number;
          verified_at?: string | null;
        };
        Update: {
          attempts?: number;
          code_hash?: string;
          created_at?: string;
          email?: string;
          expires_at?: string;
          id?: string;
          last_sent_at?: string;
          question_id?: string;
          response_id?: string;
          sends?: number;
          verified_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "email_verifications_response_id_fkey";
            columns: ["response_id"];
            isOneToOne: false;
            referencedRelation: "responses";
            referencedColumns: ["id"];
          },
        ];
      };
      embed_checks: {
        Row: {
          available: boolean;
          checked_at: string;
          embed_id: string;
          provider: string;
        };
        ComputedFields: never;
        Insert: {
          available: boolean;
          checked_at?: string;
          embed_id: string;
          provider: string;
        };
        Update: {
          available?: boolean;
          checked_at?: string;
          embed_id?: string;
          provider?: string;
        };
        Relationships: [];
      };
      enrichment_cache: {
        Row: {
          data: Json | null;
          domain: string;
          fetched_at: string;
          found: boolean;
          source: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          data?: Json | null;
          domain: string;
          fetched_at?: string;
          found: boolean;
          source: string;
          workspace_id: string;
        };
        Update: {
          data?: Json | null;
          domain?: string;
          fetched_at?: string;
          found?: boolean;
          source?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "enrichment_cache_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      enrichment_domain_leases: {
        Row: {
          domain: string;
          until: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          domain: string;
          until: string;
          workspace_id: string;
        };
        Update: {
          domain?: string;
          until?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "enrichment_domain_leases_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      enrichment_usage: {
        Row: {
          balance_checked_at: string | null;
          balance_provider: string | null;
          cache_hits: number;
          month: string;
          out_of_credits_at: string | null;
          out_of_credits_provider: string | null;
          paused_at: string | null;
          provider_balance: number | null;
          provider_lookups: number;
          warned_at: string | null;
          website_lookups: number;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          balance_checked_at?: string | null;
          balance_provider?: string | null;
          cache_hits?: number;
          month: string;
          out_of_credits_at?: string | null;
          out_of_credits_provider?: string | null;
          paused_at?: string | null;
          provider_balance?: number | null;
          provider_lookups?: number;
          warned_at?: string | null;
          website_lookups?: number;
          workspace_id: string;
        };
        Update: {
          balance_checked_at?: string | null;
          balance_provider?: string | null;
          cache_hits?: number;
          month?: string;
          out_of_credits_at?: string | null;
          out_of_credits_provider?: string | null;
          paused_at?: string | null;
          provider_balance?: number | null;
          provider_lookups?: number;
          warned_at?: string | null;
          website_lookups?: number;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "enrichment_usage_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      experiments: {
        Row: {
          created_by: string | null;
          ended_at: string | null;
          form_id: string;
          id: string;
          name: string;
          split: number;
          started_at: string;
          status: string;
          variant_form_id: string;
          winner: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_by?: string | null;
          ended_at?: string | null;
          form_id: string;
          id?: string;
          name: string;
          split?: number;
          started_at?: string;
          status?: string;
          variant_form_id: string;
          winner?: string | null;
          workspace_id: string;
        };
        Update: {
          created_by?: string | null;
          ended_at?: string | null;
          form_id?: string;
          id?: string;
          name?: string;
          split?: number;
          started_at?: string;
          status?: string;
          variant_form_id?: string;
          winner?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "experiments_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "experiments_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "experiments_variant_form_id_fkey";
            columns: ["variant_form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "experiments_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      feature_flag_overrides: {
        Row: {
          enabled: boolean;
          key: string;
          reason: string | null;
          updated_at: string;
          updated_by: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          enabled: boolean;
          key: string;
          reason?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          workspace_id: string;
        };
        Update: {
          enabled?: boolean;
          key?: string;
          reason?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "feature_flag_overrides_key_fkey";
            columns: ["key"];
            isOneToOne: false;
            referencedRelation: "feature_flags";
            referencedColumns: ["key"];
          },
          {
            foreignKeyName: "feature_flag_overrides_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      feature_flags: {
        Row: {
          enabled: boolean;
          key: string;
          reason: string | null;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          enabled?: boolean;
          key: string;
          reason?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          enabled?: boolean;
          key?: string;
          reason?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      folders: {
        Row: {
          created_at: string;
          deleted_at: string | null;
          deleted_by: string | null;
          id: string;
          name: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          deleted_at?: string | null;
          deleted_by?: string | null;
          id?: string;
          name: string;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          deleted_at?: string | null;
          deleted_by?: string | null;
          id?: string;
          name?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "folders_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      font_families: {
        Row: {
          category: string;
          family: string;
          popularity: number;
          refreshed_at: string;
          scripts: string[];
          weights: number[];
        };
        ComputedFields: never;
        Insert: {
          category: string;
          family: string;
          popularity?: number;
          refreshed_at?: string;
          scripts?: string[];
          weights: number[];
        };
        Update: {
          category?: string;
          family?: string;
          popularity?: number;
          refreshed_at?: string;
          scripts?: string[];
          weights?: number[];
        };
        Relationships: [];
      };
      form_access_secrets: {
        Row: {
          form_id: string;
          password_hash: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          form_id: string;
          password_hash: string;
          updated_at?: string;
        };
        Update: {
          form_id?: string;
          password_hash?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "form_access_secrets_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: true;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
        ];
      };
      form_ai_summaries: {
        Row: {
          form_id: string;
          generated_at: string;
          generated_by: string | null;
          response_count: number;
          summary: Json;
        };
        ComputedFields: never;
        Insert: {
          form_id: string;
          generated_at?: string;
          generated_by?: string | null;
          response_count: number;
          summary: Json;
        };
        Update: {
          form_id?: string;
          generated_at?: string;
          generated_by?: string | null;
          response_count?: number;
          summary?: Json;
        };
        Relationships: [
          {
            foreignKeyName: "form_ai_summaries_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: true;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "form_ai_summaries_generated_by_fkey";
            columns: ["generated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      form_comment_mentions: {
        Row: {
          comment_id: string;
          created_at: string;
          emailed_at: string | null;
          form_id: string;
          id: string;
          read_at: string | null;
          user_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          comment_id: string;
          created_at?: string;
          emailed_at?: string | null;
          form_id: string;
          id?: string;
          read_at?: string | null;
          user_id: string;
          workspace_id: string;
        };
        Update: {
          comment_id?: string;
          created_at?: string;
          emailed_at?: string | null;
          form_id?: string;
          id?: string;
          read_at?: string | null;
          user_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "form_comment_mentions_comment_id_fkey";
            columns: ["comment_id"];
            isOneToOne: false;
            referencedRelation: "form_comments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "form_comment_mentions_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "form_comment_mentions_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      form_comments: {
        Row: {
          author_id: string | null;
          body: string;
          created_at: string;
          edited_at: string | null;
          form_id: string;
          id: string;
          mentions: string[];
          parent_id: string | null;
          resolved_at: string | null;
          resolved_by: string | null;
          target: string;
          target_gone_at: string | null;
          target_label: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          author_id?: string | null;
          body: string;
          created_at?: string;
          edited_at?: string | null;
          form_id: string;
          id?: string;
          mentions?: string[];
          parent_id?: string | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
          target: string;
          target_gone_at?: string | null;
          target_label?: string | null;
          workspace_id: string;
        };
        Update: {
          author_id?: string | null;
          body?: string;
          created_at?: string;
          edited_at?: string | null;
          form_id?: string;
          id?: string;
          mentions?: string[];
          parent_id?: string | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
          target?: string;
          target_gone_at?: string | null;
          target_label?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "form_comments_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "form_comments_parent_id_fkey";
            columns: ["parent_id"];
            isOneToOne: false;
            referencedRelation: "form_comments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "form_comments_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      form_daily_stats: {
        Row: {
          completions: number;
          day: string;
          device: string;
          finish_buckets: number[];
          form_id: string;
          form_version_id: string;
          starts: number;
          views: number;
        };
        ComputedFields: never;
        Insert: {
          completions?: number;
          day: string;
          device: string;
          finish_buckets: number[];
          form_id: string;
          form_version_id: string;
          starts?: number;
          views?: number;
        };
        Update: {
          completions?: number;
          day?: string;
          device?: string;
          finish_buckets?: number[];
          form_id?: string;
          form_version_id?: string;
          starts?: number;
          views?: number;
        };
        Relationships: [
          {
            foreignKeyName: "form_daily_stats_form_version_id_fkey";
            columns: ["form_version_id"];
            isOneToOne: false;
            referencedRelation: "form_versions";
            referencedColumns: ["id"];
          },
        ];
      };
      form_documents: {
        Row: {
          created_at: string;
          enabled: boolean;
          form_id: string;
          id: string;
          kind: string;
          member_ids: string[];
          next_number: number;
          recipients: string;
          settings: Json;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          enabled?: boolean;
          form_id: string;
          id?: string;
          kind: string;
          member_ids?: string[];
          next_number?: number;
          recipients?: string;
          settings?: Json;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          enabled?: boolean;
          form_id?: string;
          id?: string;
          kind?: string;
          member_ids?: string[];
          next_number?: number;
          recipients?: string;
          settings?: Json;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "form_documents_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
        ];
      };
      form_draft_ops: {
        Row: {
          created_at: string;
          form_id: string;
          ops: Json;
          rev: number;
          session_id: string;
          targets: string[];
          user_id: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          form_id: string;
          ops: Json;
          rev: number;
          session_id: string;
          targets?: string[];
          user_id?: string | null;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          form_id?: string;
          ops?: Json;
          rev?: number;
          session_id?: string;
          targets?: string[];
          user_id?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "form_draft_ops_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "form_draft_ops_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      form_edit_locks: {
        Row: {
          asked_at: string | null;
          asked_by: string | null;
          asked_session: string | null;
          expires_at: string;
          form_id: string;
          session_id: string;
          target: string;
          user_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          asked_at?: string | null;
          asked_by?: string | null;
          asked_session?: string | null;
          expires_at: string;
          form_id: string;
          session_id: string;
          target: string;
          user_id: string;
          workspace_id: string;
        };
        Update: {
          asked_at?: string | null;
          asked_by?: string | null;
          asked_session?: string | null;
          expires_at?: string;
          form_id?: string;
          session_id?: string;
          target?: string;
          user_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "form_edit_locks_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "form_edit_locks_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      form_email_status: {
        Row: {
          consecutive_failures: number;
          form_id: string;
          last_attempt_at: string | null;
          last_error: string | null;
          last_success_at: string | null;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          consecutive_failures?: number;
          form_id: string;
          last_attempt_at?: string | null;
          last_error?: string | null;
          last_success_at?: string | null;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          consecutive_failures?: number;
          form_id?: string;
          last_attempt_at?: string | null;
          last_error?: string | null;
          last_success_at?: string | null;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "form_email_status_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: true;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "form_email_status_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      form_key_grants: {
        Row: {
          created_at: string;
          form_key_id: string;
          granted_by: string;
          member_id: string;
          workspace_id: string;
          wrap_epk: Json;
          wrap_iv: string;
          wrapped_private_key: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          form_key_id: string;
          granted_by: string;
          member_id: string;
          workspace_id: string;
          wrap_epk: Json;
          wrap_iv: string;
          wrapped_private_key: string;
        };
        Update: {
          created_at?: string;
          form_key_id?: string;
          granted_by?: string;
          member_id?: string;
          workspace_id?: string;
          wrap_epk?: Json;
          wrap_iv?: string;
          wrapped_private_key?: string;
        };
        Relationships: [
          {
            foreignKeyName: "form_key_grants_form_key_id_fkey";
            columns: ["form_key_id"];
            isOneToOne: false;
            referencedRelation: "form_keys";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "form_key_grants_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "form_key_grants_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      form_keys: {
        Row: {
          created_at: string;
          created_by: string;
          fingerprint: string;
          form_id: string;
          id: string;
          public_key: Json;
          retired_at: string | null;
          status: string;
          version: number;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by: string;
          fingerprint: string;
          form_id: string;
          id?: string;
          public_key: Json;
          retired_at?: string | null;
          status?: string;
          version: number;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          fingerprint?: string;
          form_id?: string;
          id?: string;
          public_key?: Json;
          retired_at?: string | null;
          status?: string;
          version?: number;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "form_keys_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "form_keys_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      form_kiosk_secrets: {
        Row: {
          form_id: string;
          pin_hash: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          form_id: string;
          pin_hash: string;
          updated_at?: string;
        };
        Update: {
          form_id?: string;
          pin_hash?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "form_kiosk_secrets_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: true;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
        ];
      };
      form_lookups: {
        Row: {
          created_at: string;
          created_by: string | null;
          enabled: boolean;
          encrypted_header: Json | null;
          form_id: string;
          header_name: string | null;
          id: string;
          name: string;
          outputs: Json;
          trigger_question_id: string;
          url: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          enabled?: boolean;
          encrypted_header?: Json | null;
          form_id: string;
          header_name?: string | null;
          id?: string;
          name: string;
          outputs: Json;
          trigger_question_id: string;
          url: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          enabled?: boolean;
          encrypted_header?: Json | null;
          form_id?: string;
          header_name?: string | null;
          id?: string;
          name?: string;
          outputs?: Json;
          trigger_question_id?: string;
          url?: string;
        };
        Relationships: [
          {
            foreignKeyName: "form_lookups_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "form_lookups_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
        ];
      };
      form_redirects: {
        Row: {
          created_at: string;
          expires_at: string;
          form_id: string;
          from_host: string;
          from_path: string;
          to_url: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          expires_at?: string;
          form_id: string;
          from_host: string;
          from_path: string;
          to_url: string;
        };
        Update: {
          created_at?: string;
          expires_at?: string;
          form_id?: string;
          from_host?: string;
          from_path?: string;
          to_url?: string;
        };
        Relationships: [
          {
            foreignKeyName: "form_redirects_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
        ];
      };
      form_response_counters: {
        Row: {
          form_id: string;
          last_number: number;
        };
        ComputedFields: never;
        Insert: {
          form_id: string;
          last_number?: number;
        };
        Update: {
          form_id?: string;
          last_number?: number;
        };
        Relationships: [
          {
            foreignKeyName: "form_response_counters_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: true;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
        ];
      };
      form_snapshots: {
        Row: {
          created_at: string;
          draft: Json;
          draft_rev: number;
          editors: string[];
          form_id: string;
          id: string;
          kind: string;
          name: string | null;
          named_by: string | null;
          published_version: number | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          draft: Json;
          draft_rev: number;
          editors?: string[];
          form_id: string;
          id?: string;
          kind: string;
          name?: string | null;
          named_by?: string | null;
          published_version?: number | null;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          draft?: Json;
          draft_rev?: number;
          editors?: string[];
          form_id?: string;
          id?: string;
          kind?: string;
          name?: string | null;
          named_by?: string | null;
          published_version?: number | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "form_snapshots_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "form_snapshots_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      form_test_links: {
        Row: {
          created_at: string;
          created_by: string | null;
          expires_at: string | null;
          form_id: string;
          id: string;
          name: string;
          revoked_at: string | null;
          settings: Json;
          target: string;
          token_hash: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          expires_at?: string | null;
          form_id: string;
          id?: string;
          name: string;
          revoked_at?: string | null;
          settings?: Json;
          target?: string;
          token_hash: string;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          expires_at?: string | null;
          form_id?: string;
          id?: string;
          name?: string;
          revoked_at?: string | null;
          settings?: Json;
          target?: string;
          token_hash?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "form_test_links_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "form_test_links_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      form_translations: {
        Row: {
          form_id: string;
          key: string;
          lang: string;
          locked: boolean;
          look_reason: string | null;
          needs_look: boolean;
          origin: string;
          source_text: string;
          text: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          form_id: string;
          key: string;
          lang: string;
          locked?: boolean;
          look_reason?: string | null;
          needs_look?: boolean;
          origin: string;
          source_text: string;
          text: string;
          updated_at?: string;
        };
        Update: {
          form_id?: string;
          key?: string;
          lang?: string;
          locked?: boolean;
          look_reason?: string | null;
          needs_look?: boolean;
          origin?: string;
          source_text?: string;
          text?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "form_translations_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
        ];
      };
      form_versions: {
        Row: {
          created_at: string;
          form_id: string;
          id: string;
          published_at: string | null;
          published_by: string | null;
          revision: number;
          schema: Json;
          status: Database["public"]["Enums"]["form_version_status"];
          updated_at: string;
          version_number: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          form_id: string;
          id?: string;
          published_at?: string | null;
          published_by?: string | null;
          revision?: number;
          schema: Json;
          status?: Database["public"]["Enums"]["form_version_status"];
          updated_at?: string;
          version_number: number;
        };
        Update: {
          created_at?: string;
          form_id?: string;
          id?: string;
          published_at?: string | null;
          published_by?: string | null;
          revision?: number;
          schema?: Json;
          status?: Database["public"]["Enums"]["form_version_status"];
          updated_at?: string;
          version_number?: number;
        };
        Relationships: [
          {
            foreignKeyName: "form_versions_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "form_versions_published_by_fkey";
            columns: ["published_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      forms: {
        Row: {
          ai_lead_criteria: string | null;
          archived_at: string | null;
          archived_by: string | null;
          captcha_required: boolean;
          category: string | null;
          chat_agent: Json | null;
          closed_button_label: string | null;
          closed_button_url: string | null;
          closed_message: string | null;
          closed_title: string | null;
          closes_at: string | null;
          confidential: Json | null;
          created_at: string;
          created_by: string;
          custom_code: Json | null;
          custom_code_off_at: string | null;
          custom_code_off_by: string | null;
          custom_code_off_reason: string | null;
          deleted_at: string | null;
          deleted_by: string | null;
          description: string | null;
          document_tag_keys: Json;
          duplicate_blocking: Json | null;
          embed_config: Json;
          embed_origins: string[] | null;
          encryption: Json | null;
          enrichment: Json | null;
          folder_id: string | null;
          full_message: string | null;
          ga_measurement_id: string | null;
          geo_rule: Json | null;
          gtm_container_id: string | null;
          id: string;
          import_report: Json | null;
          keep_consent_certificates: boolean;
          kiosk_config: Json | null;
          last_response_number: number;
          linkedin_conversion_id: string | null;
          linkedin_partner_id: string | null;
          meta_pixel_id: string | null;
          moved_from: Json | null;
          not_open_button_label: string | null;
          not_open_button_url: string | null;
          not_open_countdown: boolean;
          not_open_message: string | null;
          not_open_title: string | null;
          opened_notified_at: string | null;
          opens_at: string | null;
          partial_retention_days: number | null;
          payment_config: Json | null;
          pixel_consent: string;
          reconnect_after_restore: string[];
          response_cap: number | null;
          response_edits: Json | null;
          resume_links_enabled: boolean;
          save_partial_responses: boolean;
          schedule_tz: string | null;
          seo: Json;
          seo_live: Json;
          signing_setup: Json | null;
          slug: string;
          source_template_slug: string | null;
          staff_pause_message: string | null;
          staff_paused_at: string | null;
          staff_paused_by: string | null;
          tiktok_pixel_id: string | null;
          title: string;
          translation_options: Json;
          updated_at: string;
          workspace_id: string;
          workspace_template_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          ai_lead_criteria?: string | null;
          archived_at?: string | null;
          archived_by?: string | null;
          captcha_required?: boolean;
          category?: string | null;
          chat_agent?: Json | null;
          closed_button_label?: string | null;
          closed_button_url?: string | null;
          closed_message?: string | null;
          closed_title?: string | null;
          closes_at?: string | null;
          confidential?: Json | null;
          created_at?: string;
          created_by: string;
          custom_code?: Json | null;
          custom_code_off_at?: string | null;
          custom_code_off_by?: string | null;
          custom_code_off_reason?: string | null;
          deleted_at?: string | null;
          deleted_by?: string | null;
          description?: string | null;
          document_tag_keys?: Json;
          duplicate_blocking?: Json | null;
          embed_config?: Json;
          embed_origins?: string[] | null;
          encryption?: Json | null;
          enrichment?: Json | null;
          folder_id?: string | null;
          full_message?: string | null;
          ga_measurement_id?: string | null;
          geo_rule?: Json | null;
          gtm_container_id?: string | null;
          id?: string;
          import_report?: Json | null;
          keep_consent_certificates?: boolean;
          kiosk_config?: Json | null;
          last_response_number?: number;
          linkedin_conversion_id?: string | null;
          linkedin_partner_id?: string | null;
          meta_pixel_id?: string | null;
          moved_from?: Json | null;
          not_open_button_label?: string | null;
          not_open_button_url?: string | null;
          not_open_countdown?: boolean;
          not_open_message?: string | null;
          not_open_title?: string | null;
          opened_notified_at?: string | null;
          opens_at?: string | null;
          partial_retention_days?: number | null;
          payment_config?: Json | null;
          pixel_consent?: string;
          reconnect_after_restore?: string[];
          response_cap?: number | null;
          response_edits?: Json | null;
          resume_links_enabled?: boolean;
          save_partial_responses?: boolean;
          schedule_tz?: string | null;
          seo?: Json;
          seo_live?: Json;
          signing_setup?: Json | null;
          slug: string;
          source_template_slug?: string | null;
          staff_pause_message?: string | null;
          staff_paused_at?: string | null;
          staff_paused_by?: string | null;
          tiktok_pixel_id?: string | null;
          title: string;
          translation_options?: Json;
          updated_at?: string;
          workspace_id: string;
          workspace_template_id?: string | null;
        };
        Update: {
          ai_lead_criteria?: string | null;
          archived_at?: string | null;
          archived_by?: string | null;
          captcha_required?: boolean;
          category?: string | null;
          chat_agent?: Json | null;
          closed_button_label?: string | null;
          closed_button_url?: string | null;
          closed_message?: string | null;
          closed_title?: string | null;
          closes_at?: string | null;
          confidential?: Json | null;
          created_at?: string;
          created_by?: string;
          custom_code?: Json | null;
          custom_code_off_at?: string | null;
          custom_code_off_by?: string | null;
          custom_code_off_reason?: string | null;
          deleted_at?: string | null;
          deleted_by?: string | null;
          description?: string | null;
          document_tag_keys?: Json;
          duplicate_blocking?: Json | null;
          embed_config?: Json;
          embed_origins?: string[] | null;
          encryption?: Json | null;
          enrichment?: Json | null;
          folder_id?: string | null;
          full_message?: string | null;
          ga_measurement_id?: string | null;
          geo_rule?: Json | null;
          gtm_container_id?: string | null;
          id?: string;
          import_report?: Json | null;
          keep_consent_certificates?: boolean;
          kiosk_config?: Json | null;
          last_response_number?: number;
          linkedin_conversion_id?: string | null;
          linkedin_partner_id?: string | null;
          meta_pixel_id?: string | null;
          moved_from?: Json | null;
          not_open_button_label?: string | null;
          not_open_button_url?: string | null;
          not_open_countdown?: boolean;
          not_open_message?: string | null;
          not_open_title?: string | null;
          opened_notified_at?: string | null;
          opens_at?: string | null;
          partial_retention_days?: number | null;
          payment_config?: Json | null;
          pixel_consent?: string;
          reconnect_after_restore?: string[];
          response_cap?: number | null;
          response_edits?: Json | null;
          resume_links_enabled?: boolean;
          save_partial_responses?: boolean;
          schedule_tz?: string | null;
          seo?: Json;
          seo_live?: Json;
          signing_setup?: Json | null;
          slug?: string;
          source_template_slug?: string | null;
          staff_pause_message?: string | null;
          staff_paused_at?: string | null;
          staff_paused_by?: string | null;
          tiktok_pixel_id?: string | null;
          title?: string;
          translation_options?: Json;
          updated_at?: string;
          workspace_id?: string;
          workspace_template_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "forms_archived_by_fkey";
            columns: ["archived_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "forms_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "forms_folder_id_fkey";
            columns: ["folder_id"];
            isOneToOne: false;
            referencedRelation: "folders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "forms_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "forms_workspace_template_id_fkey";
            columns: ["workspace_template_id"];
            isOneToOne: false;
            referencedRelation: "workspace_templates";
            referencedColumns: ["id"];
          },
        ];
      };
      generated_documents: {
        Row: {
          attempts: number;
          automation_run_id: string | null;
          counted: boolean;
          created_at: string;
          document_template_id: string | null;
          drive_file_id: string | null;
          error: string | null;
          file_name: string;
          form_id: string;
          format: string;
          id: string;
          is_test: boolean;
          locked_until: string | null;
          made_by: string;
          next_attempt_at: string;
          pdf_template_id: string | null;
          ready_at: string | null;
          respondent_emailed_at: string | null;
          response_id: string | null;
          sha256: string | null;
          size_bytes: number | null;
          status: string;
          storage_path: string | null;
          template_name: string;
          template_version: number;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          automation_run_id?: string | null;
          counted?: boolean;
          created_at?: string;
          document_template_id?: string | null;
          drive_file_id?: string | null;
          error?: string | null;
          file_name: string;
          form_id: string;
          format: string;
          id?: string;
          is_test?: boolean;
          locked_until?: string | null;
          made_by: string;
          next_attempt_at?: string;
          pdf_template_id?: string | null;
          ready_at?: string | null;
          respondent_emailed_at?: string | null;
          response_id?: string | null;
          sha256?: string | null;
          size_bytes?: number | null;
          status?: string;
          storage_path?: string | null;
          template_name: string;
          template_version: number;
          workspace_id: string;
        };
        Update: {
          attempts?: number;
          automation_run_id?: string | null;
          counted?: boolean;
          created_at?: string;
          document_template_id?: string | null;
          drive_file_id?: string | null;
          error?: string | null;
          file_name?: string;
          form_id?: string;
          format?: string;
          id?: string;
          is_test?: boolean;
          locked_until?: string | null;
          made_by?: string;
          next_attempt_at?: string;
          pdf_template_id?: string | null;
          ready_at?: string | null;
          respondent_emailed_at?: string | null;
          response_id?: string | null;
          sha256?: string | null;
          size_bytes?: number | null;
          status?: string;
          storage_path?: string | null;
          template_name?: string;
          template_version?: number;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "generated_documents_automation_run_fk";
            columns: ["automation_run_id"];
            isOneToOne: false;
            referencedRelation: "automation_runs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "generated_documents_document_template_id_fkey";
            columns: ["document_template_id"];
            isOneToOne: false;
            referencedRelation: "document_templates";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "generated_documents_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "generated_documents_pdf_template_id_fkey";
            columns: ["pdf_template_id"];
            isOneToOne: false;
            referencedRelation: "pdf_templates";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "generated_documents_response_id_fkey";
            columns: ["response_id"];
            isOneToOne: false;
            referencedRelation: "responses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "generated_documents_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      geo_admin1: {
        Row: {
          code: string;
          country_iso2: string;
          geoname_id: number | null;
          loaded_at: string;
          name: string;
        };
        ComputedFields: never;
        Insert: {
          code: string;
          country_iso2: string;
          geoname_id?: number | null;
          loaded_at?: string;
          name: string;
        };
        Update: {
          code?: string;
          country_iso2?: string;
          geoname_id?: number | null;
          loaded_at?: string;
          name?: string;
        };
        Relationships: [];
      };
      geo_block_days: {
        Row: {
          blocked: number;
          day: string;
          form_id: string;
        };
        ComputedFields: never;
        Insert: {
          blocked?: number;
          day: string;
          form_id: string;
        };
        Update: {
          blocked?: number;
          day?: string;
          form_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "geo_block_days_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
        ];
      };
      geo_blocks: {
        Row: {
          country: string;
          created_at: string;
          device: string;
          form_id: string;
          hour_bucket: string;
          id: number;
          kind: string;
          visitor_hash: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          country: string;
          created_at?: string;
          device: string;
          form_id: string;
          hour_bucket?: string;
          id?: never;
          kind: string;
          visitor_hash: string;
          workspace_id: string;
        };
        Update: {
          country?: string;
          created_at?: string;
          device?: string;
          form_id?: string;
          hour_bucket?: string;
          id?: never;
          kind?: string;
          visitor_hash?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "geo_blocks_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "geo_blocks_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      geo_cities: {
        Row: {
          admin1_code: string;
          ascii_name: string;
          country_iso2: string;
          feature_code: string;
          geoname_id: number;
          loaded_at: string;
          name: string;
          population: number;
        };
        ComputedFields: never;
        Insert: {
          admin1_code: string;
          ascii_name: string;
          country_iso2: string;
          feature_code?: string;
          geoname_id: number;
          loaded_at?: string;
          name: string;
          population?: number;
        };
        Update: {
          admin1_code?: string;
          ascii_name?: string;
          country_iso2?: string;
          feature_code?: string;
          geoname_id?: number;
          loaded_at?: string;
          name?: string;
          population?: number;
        };
        Relationships: [];
      };
      geo_countries: {
        Row: {
          geoname_id: number | null;
          iso2: string;
          loaded_at: string;
          name: string;
        };
        ComputedFields: never;
        Insert: {
          geoname_id?: number | null;
          iso2: string;
          loaded_at?: string;
          name: string;
        };
        Update: {
          geoname_id?: number | null;
          iso2?: string;
          loaded_at?: string;
          name?: string;
        };
        Relationships: [];
      };
      import_items: {
        Row: {
          id: number;
          import_id: string;
          kind: string;
          label: string;
          note: string | null;
          question_id: string | null;
          result: string;
          source_ref: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          id?: never;
          import_id: string;
          kind: string;
          label?: string;
          note?: string | null;
          question_id?: string | null;
          result: string;
          source_ref: string;
          workspace_id: string;
        };
        Update: {
          id?: never;
          import_id?: string;
          kind?: string;
          label?: string;
          note?: string | null;
          question_id?: string | null;
          result?: string;
          source_ref?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "import_items_import_id_fkey";
            columns: ["import_id"];
            isOneToOne: false;
            referencedRelation: "imports";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "import_items_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      imports: {
        Row: {
          batch_id: string;
          counts: Json;
          created_at: string;
          created_by: string | null;
          cursor: Json | null;
          error: string | null;
          finished_at: string | null;
          form_id: string | null;
          form_version_id: string | null;
          id: string;
          include_responses: boolean;
          last_synced_at: string | null;
          locked_until: string | null;
          phase: string;
          source_form_id: string;
          source_name: string;
          status: string;
          sync_until: string | null;
          token_ciphertext: Json | null;
          token_deleted_at: string | null;
          token_expires_at: string | null;
          tool: string;
          undone_at: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          batch_id?: string;
          counts?: Json;
          created_at?: string;
          created_by?: string | null;
          cursor?: Json | null;
          error?: string | null;
          finished_at?: string | null;
          form_id?: string | null;
          form_version_id?: string | null;
          id?: string;
          include_responses?: boolean;
          last_synced_at?: string | null;
          locked_until?: string | null;
          phase?: string;
          source_form_id: string;
          source_name?: string;
          status?: string;
          sync_until?: string | null;
          token_ciphertext?: Json | null;
          token_deleted_at?: string | null;
          token_expires_at?: string | null;
          tool: string;
          undone_at?: string | null;
          workspace_id: string;
        };
        Update: {
          batch_id?: string;
          counts?: Json;
          created_at?: string;
          created_by?: string | null;
          cursor?: Json | null;
          error?: string | null;
          finished_at?: string | null;
          form_id?: string | null;
          form_version_id?: string | null;
          id?: string;
          include_responses?: boolean;
          last_synced_at?: string | null;
          locked_until?: string | null;
          phase?: string;
          source_form_id?: string;
          source_name?: string;
          status?: string;
          sync_until?: string | null;
          token_ciphertext?: Json | null;
          token_deleted_at?: string | null;
          token_expires_at?: string | null;
          tool?: string;
          undone_at?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "imports_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "imports_form_version_id_fkey";
            columns: ["form_version_id"];
            isOneToOne: false;
            referencedRelation: "form_versions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "imports_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      integration_credentials: {
        Row: {
          created_at: string;
          encrypted: Json;
          id: string;
          label: string | null;
          provider: string;
          status: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          encrypted: Json;
          id?: string;
          label?: string | null;
          provider: string;
          status?: string;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          encrypted?: Json;
          id?: string;
          label?: string | null;
          provider?: string;
          status?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "integration_credentials_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      integration_requests: {
        Row: {
          created_at: string;
          details: string | null;
          id: string;
          service: string;
          user_id: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          details?: string | null;
          id?: string;
          service: string;
          user_id?: string | null;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          details?: string | null;
          id?: string;
          service?: string;
          user_id?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "integration_requests_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      media_files: {
        Row: {
          created_at: string;
          created_by: string | null;
          height: number | null;
          id: string;
          kind: string;
          mime_type: string;
          name: string;
          size_bytes: number;
          storage_path: string;
          updated_at: string;
          url: string;
          width: number | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          height?: number | null;
          id?: string;
          kind?: string;
          mime_type: string;
          name: string;
          size_bytes: number;
          storage_path: string;
          updated_at?: string;
          url: string;
          width?: number | null;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          height?: number | null;
          id?: string;
          kind?: string;
          mime_type?: string;
          name?: string;
          size_bytes?: number;
          storage_path?: string;
          updated_at?: string;
          url?: string;
          width?: number | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "media_files_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "media_files_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      member_keys: {
        Row: {
          created_at: string;
          encrypted_private_key: string;
          fingerprint: string;
          iv: string;
          kdf_iterations: number;
          kdf_salt: string;
          member_id: string;
          public_key: Json;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          encrypted_private_key: string;
          fingerprint: string;
          iv: string;
          kdf_iterations?: number;
          kdf_salt: string;
          member_id: string;
          public_key: Json;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          encrypted_private_key?: string;
          fingerprint?: string;
          iv?: string;
          kdf_iterations?: number;
          kdf_salt?: string;
          member_id?: string;
          public_key?: Json;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "member_keys_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "member_keys_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      meta_capi_deliveries: {
        Row: {
          attempts: number;
          created_at: string;
          error_code: number | null;
          error_message: string | null;
          event_id: string;
          event_name: string;
          event_time: string;
          fbtrace_id: string | null;
          form_id: string;
          http_status: number | null;
          id: string;
          meta_response: Json | null;
          next_attempt_at: string | null;
          payload: Json;
          pixel_fired: boolean | null;
          response_id: string | null;
          sent_at: string | null;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          created_at?: string;
          error_code?: number | null;
          error_message?: string | null;
          event_id: string;
          event_name: string;
          event_time: string;
          fbtrace_id?: string | null;
          form_id: string;
          http_status?: number | null;
          id?: string;
          meta_response?: Json | null;
          next_attempt_at?: string | null;
          payload: Json;
          pixel_fired?: boolean | null;
          response_id?: string | null;
          sent_at?: string | null;
          status?: string;
        };
        Update: {
          attempts?: number;
          created_at?: string;
          error_code?: number | null;
          error_message?: string | null;
          event_id?: string;
          event_name?: string;
          event_time?: string;
          fbtrace_id?: string | null;
          form_id?: string;
          http_status?: number | null;
          id?: string;
          meta_response?: Json | null;
          next_attempt_at?: string | null;
          payload?: Json;
          pixel_fired?: boolean | null;
          response_id?: string | null;
          sent_at?: string | null;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "meta_capi_deliveries_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "meta_capi_deliveries_response_id_fkey";
            columns: ["response_id"];
            isOneToOne: false;
            referencedRelation: "responses";
            referencedColumns: ["id"];
          },
        ];
      };
      meta_capi_settings: {
        Row: {
          consent_mode: string;
          consent_text: string;
          default_country_code: string;
          enabled: boolean;
          events: Json;
          form_id: string;
          last_error: string | null;
          last_event_at: string | null;
          match_fields: Json;
          privacy_url: string | null;
          question_map: Json;
          status: string;
          test_event_code: string | null;
          token: Json | null;
          token_alerted_at: string | null;
          token_hint: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          consent_mode?: string;
          consent_text: string;
          default_country_code?: string;
          enabled?: boolean;
          events?: Json;
          form_id: string;
          last_error?: string | null;
          last_event_at?: string | null;
          match_fields?: Json;
          privacy_url?: string | null;
          question_map?: Json;
          status?: string;
          test_event_code?: string | null;
          token?: Json | null;
          token_alerted_at?: string | null;
          token_hint?: string | null;
          updated_at?: string;
        };
        Update: {
          consent_mode?: string;
          consent_text?: string;
          default_country_code?: string;
          enabled?: boolean;
          events?: Json;
          form_id?: string;
          last_error?: string | null;
          last_event_at?: string | null;
          match_fields?: Json;
          privacy_url?: string | null;
          question_map?: Json;
          status?: string;
          test_event_code?: string | null;
          token?: Json | null;
          token_alerted_at?: string | null;
          token_hint?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "meta_capi_settings_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: true;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
        ];
      };
      mfa_recovery_codes: {
        Row: {
          code_hash: string;
          created_at: string;
          id: number;
          used_at: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          code_hash: string;
          created_at?: string;
          id?: never;
          used_at?: string | null;
          user_id: string;
        };
        Update: {
          code_hash?: string;
          created_at?: string;
          id?: never;
          used_at?: string | null;
          user_id?: string;
        };
        Relationships: [];
      };
      notification_digests: {
        Row: {
          enabled: boolean;
          form_id: string;
          frequency: string;
          last_sent_on: string | null;
          member_ids: string[];
          time_zone: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          enabled?: boolean;
          form_id: string;
          frequency?: string;
          last_sent_on?: string | null;
          member_ids: string[];
          time_zone?: string;
          updated_at?: string;
        };
        Update: {
          enabled?: boolean;
          form_id?: string;
          frequency?: string;
          last_sent_on?: string | null;
          member_ids?: string[];
          time_zone?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "notification_digests_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: true;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
        ];
      };
      notification_rules: {
        Row: {
          attach_document: string | null;
          condition: Json | null;
          created_at: string;
          enabled: boolean;
          form_id: string;
          id: string;
          include_answers: boolean;
          member_ids: string[];
          name: string;
          subject: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          attach_document?: string | null;
          condition?: Json | null;
          created_at?: string;
          enabled?: boolean;
          form_id: string;
          id?: string;
          include_answers?: boolean;
          member_ids: string[];
          name: string;
          subject?: string | null;
          updated_at?: string;
        };
        Update: {
          attach_document?: string | null;
          condition?: Json | null;
          created_at?: string;
          enabled?: boolean;
          form_id?: string;
          id?: string;
          include_answers?: boolean;
          member_ids?: string[];
          name?: string;
          subject?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "notification_rules_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
        ];
      };
      notification_settings: {
        Row: {
          created_at: string;
          enabled: boolean;
          form_id: string;
          id: string;
          member_ids: string[];
          opening_email: boolean;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          enabled?: boolean;
          form_id: string;
          id?: string;
          member_ids?: string[];
          opening_email?: boolean;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          enabled?: boolean;
          form_id?: string;
          id?: string;
          member_ids?: string[];
          opening_email?: boolean;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "notification_settings_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: true;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
        ];
      };
      option_limits: {
        Row: {
          fill_notified_at: string | null;
          filled_at: string | null;
          form_id: string;
          held: number;
          max_count: number;
          option_id: string;
          question_id: string;
          taken: number;
        };
        ComputedFields: never;
        Insert: {
          fill_notified_at?: string | null;
          filled_at?: string | null;
          form_id: string;
          held?: number;
          max_count: number;
          option_id: string;
          question_id: string;
          taken?: number;
        };
        Update: {
          fill_notified_at?: string | null;
          filled_at?: string | null;
          form_id?: string;
          held?: number;
          max_count?: number;
          option_id?: string;
          question_id?: string;
          taken?: number;
        };
        Relationships: [
          {
            foreignKeyName: "option_limits_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
        ];
      };
      option_places: {
        Row: {
          created_at: string;
          expires_at: string | null;
          form_id: string;
          option_id: string;
          qty: number;
          question_id: string;
          response_id: string;
          state: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          expires_at?: string | null;
          form_id: string;
          option_id: string;
          qty: number;
          question_id: string;
          response_id: string;
          state: string;
        };
        Update: {
          created_at?: string;
          expires_at?: string | null;
          form_id?: string;
          option_id?: string;
          qty?: number;
          question_id?: string;
          response_id?: string;
          state?: string;
        };
        Relationships: [
          {
            foreignKeyName: "option_places_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "option_places_response_id_fkey";
            columns: ["response_id"];
            isOneToOne: false;
            referencedRelation: "responses";
            referencedColumns: ["id"];
          },
        ];
      };
      outgoing_emails: {
        Row: {
          always_deliver: boolean;
          attempts: number;
          created_at: string;
          id: string;
          idempotency_key: string | null;
          label: string;
          last_reply: string | null;
          locked_until: string | null;
          next_attempt_at: string;
          payload: Json | null;
          queued_at: string;
          sent_at: string | null;
          status: string;
          via: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          always_deliver?: boolean;
          attempts?: number;
          created_at?: string;
          id?: string;
          idempotency_key?: string | null;
          label: string;
          last_reply?: string | null;
          locked_until?: string | null;
          next_attempt_at?: string;
          payload?: Json | null;
          queued_at?: string;
          sent_at?: string | null;
          status?: string;
          via?: string;
          workspace_id: string;
        };
        Update: {
          always_deliver?: boolean;
          attempts?: number;
          created_at?: string;
          id?: string;
          idempotency_key?: string | null;
          label?: string;
          last_reply?: string | null;
          locked_until?: string | null;
          next_attempt_at?: string;
          payload?: Json | null;
          queued_at?: string;
          sent_at?: string | null;
          status?: string;
          via?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "outgoing_emails_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      owner_email_log: {
        Row: {
          attempts: number;
          created_at: string;
          form_id: string;
          id: string;
          idempotency_key: string;
          kind: string;
          last_error: string | null;
          next_attempt_at: string;
          provider_message_id: string | null;
          recipient: string;
          response_id: string | null;
          sent_at: string | null;
          status: string;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          created_at?: string;
          form_id: string;
          id?: string;
          idempotency_key: string;
          kind?: string;
          last_error?: string | null;
          next_attempt_at?: string;
          provider_message_id?: string | null;
          recipient: string;
          response_id?: string | null;
          sent_at?: string | null;
          status?: string;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          attempts?: number;
          created_at?: string;
          form_id?: string;
          id?: string;
          idempotency_key?: string;
          kind?: string;
          last_error?: string | null;
          next_attempt_at?: string;
          provider_message_id?: string | null;
          recipient?: string;
          response_id?: string | null;
          sent_at?: string | null;
          status?: string;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "owner_email_log_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "owner_email_log_response_id_fkey";
            columns: ["response_id"];
            isOneToOne: false;
            referencedRelation: "responses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "owner_email_log_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      payment_attempts: {
        Row: {
          amount: number;
          checked_at: string | null;
          checkout_url: string | null;
          coupon_code: string | null;
          coupon_id: string | null;
          created_at: string;
          currency: string;
          discount: number;
          error: string | null;
          form_id: string;
          id: string;
          livemode: boolean;
          provider: string;
          provider_payment_id: string | null;
          provider_ref: string;
          response_id: string;
          status: string;
          subtotal: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          checked_at?: string | null;
          checkout_url?: string | null;
          coupon_code?: string | null;
          coupon_id?: string | null;
          created_at?: string;
          currency: string;
          discount?: number;
          error?: string | null;
          form_id: string;
          id?: string;
          livemode?: boolean;
          provider: string;
          provider_payment_id?: string | null;
          provider_ref: string;
          response_id: string;
          status?: string;
          subtotal: number;
          updated_at?: string;
        };
        Update: {
          amount?: number;
          checked_at?: string | null;
          checkout_url?: string | null;
          coupon_code?: string | null;
          coupon_id?: string | null;
          created_at?: string;
          currency?: string;
          discount?: number;
          error?: string | null;
          form_id?: string;
          id?: string;
          livemode?: boolean;
          provider?: string;
          provider_payment_id?: string | null;
          provider_ref?: string;
          response_id?: string;
          status?: string;
          subtotal?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "payment_attempts_coupon_id_fkey";
            columns: ["coupon_id"];
            isOneToOne: false;
            referencedRelation: "coupons";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_attempts_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_attempts_response_id_fkey";
            columns: ["response_id"];
            isOneToOne: false;
            referencedRelation: "responses";
            referencedColumns: ["id"];
          },
        ];
      };
      payments: {
        Row: {
          amount: number;
          checkout_session_id: string | null;
          coupon_code: string | null;
          coupon_id: string | null;
          created_at: string;
          currency: string;
          discount: number;
          form_id: string;
          livemode: boolean;
          paid_at: string | null;
          provider: string;
          provider_payment_id: string | null;
          refunded_amount: number;
          response_id: string;
          status: string;
          subtotal: number | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          checkout_session_id?: string | null;
          coupon_code?: string | null;
          coupon_id?: string | null;
          created_at?: string;
          currency: string;
          discount?: number;
          form_id: string;
          livemode?: boolean;
          paid_at?: string | null;
          provider?: string;
          provider_payment_id?: string | null;
          refunded_amount?: number;
          response_id: string;
          status?: string;
          subtotal?: number | null;
          updated_at?: string;
        };
        Update: {
          amount?: number;
          checkout_session_id?: string | null;
          coupon_code?: string | null;
          coupon_id?: string | null;
          created_at?: string;
          currency?: string;
          discount?: number;
          form_id?: string;
          livemode?: boolean;
          paid_at?: string | null;
          provider?: string;
          provider_payment_id?: string | null;
          refunded_amount?: number;
          response_id?: string;
          status?: string;
          subtotal?: number | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "payments_coupon_id_fkey";
            columns: ["coupon_id"];
            isOneToOne: false;
            referencedRelation: "coupons";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payments_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payments_response_id_fkey";
            columns: ["response_id"];
            isOneToOne: true;
            referencedRelation: "responses";
            referencedColumns: ["id"];
          },
        ];
      };
      pdf_templates: {
        Row: {
          created_at: string;
          created_by: string | null;
          fields: Json;
          form_id: string;
          id: string;
          links: Json;
          made_form_id: string | null;
          missing_notified: string[];
          name: string;
          page_count: number;
          page_sizes: Json;
          settings: Json;
          source_bytes: number;
          source_name: string;
          source_path: string;
          source_sha256: string;
          updated_at: string;
          updated_by: string | null;
          version: number;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          fields?: Json;
          form_id: string;
          id?: string;
          links?: Json;
          made_form_id?: string | null;
          missing_notified?: string[];
          name: string;
          page_count: number;
          page_sizes: Json;
          settings?: Json;
          source_bytes: number;
          source_name: string;
          source_path: string;
          source_sha256: string;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          fields?: Json;
          form_id?: string;
          id?: string;
          links?: Json;
          made_form_id?: string | null;
          missing_notified?: string[];
          name?: string;
          page_count?: number;
          page_sizes?: Json;
          settings?: Json;
          source_bytes?: number;
          source_name?: string;
          source_path?: string;
          source_sha256?: string;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pdf_templates_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pdf_templates_made_form_id_fkey";
            columns: ["made_form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pdf_templates_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      plans: {
        Row: {
          annual_inr: number | null;
          annual_usd: number | null;
          entitlements: Json;
          id: string;
          is_public: boolean;
          monthly_inr: number | null;
          monthly_usd: number | null;
          name: string;
          sort_order: number;
          tagline: string | null;
        };
        ComputedFields: never;
        Insert: {
          annual_inr?: number | null;
          annual_usd?: number | null;
          entitlements?: Json;
          id: string;
          is_public?: boolean;
          monthly_inr?: number | null;
          monthly_usd?: number | null;
          name: string;
          sort_order?: number;
          tagline?: string | null;
        };
        Update: {
          annual_inr?: number | null;
          annual_usd?: number | null;
          entitlements?: Json;
          id?: string;
          is_public?: boolean;
          monthly_inr?: number | null;
          monthly_usd?: number | null;
          name?: string;
          sort_order?: number;
          tagline?: string | null;
        };
        Relationships: [];
      };
      portal_codes: {
        Row: {
          attempts: number;
          cancelled_at: string | null;
          code_hash: string;
          created_at: string;
          email_hash: string;
          expires_at: string;
          id: string;
          salt: string;
          used_at: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          cancelled_at?: string | null;
          code_hash: string;
          created_at?: string;
          email_hash: string;
          expires_at: string;
          id?: string;
          salt: string;
          used_at?: string | null;
          workspace_id: string;
        };
        Update: {
          attempts?: number;
          cancelled_at?: string | null;
          code_hash?: string;
          created_at?: string;
          email_hash?: string;
          expires_at?: string;
          id?: string;
          salt?: string;
          used_at?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "portal_codes_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      portal_forms: {
        Row: {
          added_at: string;
          form_id: string;
          hidden_question_ids: string[];
          identity_question_id: string;
          show_answers: boolean;
          show_documents: boolean;
          show_status: boolean;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          added_at?: string;
          form_id: string;
          hidden_question_ids?: string[];
          identity_question_id: string;
          show_answers?: boolean;
          show_documents?: boolean;
          show_status?: boolean;
          workspace_id: string;
        };
        Update: {
          added_at?: string;
          form_id?: string;
          hidden_question_ids?: string[];
          identity_question_id?: string;
          show_answers?: boolean;
          show_documents?: boolean;
          show_status?: boolean;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "portal_forms_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: true;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "portal_forms_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      portal_sessions: {
        Row: {
          created_at: string;
          email: string;
          expires_at: string;
          id: string;
          ip: unknown;
          last_seen_at: string;
          revoked_at: string | null;
          token_hash: string;
          user_agent: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          email: string;
          expires_at: string;
          id?: string;
          ip?: unknown;
          last_seen_at?: string;
          revoked_at?: string | null;
          token_hash: string;
          user_agent?: string | null;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          email?: string;
          expires_at?: string;
          id?: string;
          ip?: unknown;
          last_seen_at?: string;
          revoked_at?: string | null;
          token_hash?: string;
          user_agent?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "portal_sessions_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      portal_settings: {
        Row: {
          downgrade_warned_at: string | null;
          enabled: boolean;
          help_email: string | null;
          name: string;
          session_days: number;
          shared_computers: boolean;
          updated_at: string;
          welcome: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          downgrade_warned_at?: string | null;
          enabled?: boolean;
          help_email?: string | null;
          name: string;
          session_days?: number;
          shared_computers?: boolean;
          updated_at?: string;
          welcome?: string | null;
          workspace_id: string;
        };
        Update: {
          downgrade_warned_at?: string | null;
          enabled?: boolean;
          help_email?: string | null;
          name?: string;
          session_days?: number;
          shared_computers?: boolean;
          updated_at?: string;
          welcome?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "portal_settings_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: true;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      prefill_lookup_days: {
        Row: {
          day: string;
          failures: number;
          form_id: string;
          lookups: number;
          no_match: number;
          timeouts: number;
        };
        ComputedFields: never;
        Insert: {
          day: string;
          failures?: number;
          form_id: string;
          lookups?: number;
          no_match?: number;
          timeouts?: number;
        };
        Update: {
          day?: string;
          failures?: number;
          form_id?: string;
          lookups?: number;
          no_match?: number;
          timeouts?: number;
        };
        Relationships: [
          {
            foreignKeyName: "prefill_lookup_days_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
        ];
      };
      prefill_sources: {
        Row: {
          connection_id: string | null;
          created_at: string;
          enabled: boolean;
          failing_since: string | null;
          failure_emailed_at: string | null;
          fields: Json;
          form_id: string;
          id: string;
          key: Json;
          last_error: string | null;
          link_secret: Json;
          locator: Json;
          on_no_match: string;
          paused: boolean;
          provider: string;
          stop_message: string | null;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          connection_id?: string | null;
          created_at?: string;
          enabled?: boolean;
          failing_since?: string | null;
          failure_emailed_at?: string | null;
          fields: Json;
          form_id: string;
          id?: string;
          key: Json;
          last_error?: string | null;
          link_secret: Json;
          locator: Json;
          on_no_match?: string;
          paused?: boolean;
          provider: string;
          stop_message?: string | null;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          connection_id?: string | null;
          created_at?: string;
          enabled?: boolean;
          failing_since?: string | null;
          failure_emailed_at?: string | null;
          fields?: Json;
          form_id?: string;
          id?: string;
          key?: Json;
          last_error?: string | null;
          link_secret?: Json;
          locator?: Json;
          on_no_match?: string;
          paused?: boolean;
          provider?: string;
          stop_message?: string | null;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "prefill_sources_connection_id_fkey";
            columns: ["connection_id"];
            isOneToOne: false;
            referencedRelation: "connector_connections";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "prefill_sources_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: true;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "prefill_sources_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          created_at: string;
          email: string;
          full_name: string | null;
          id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          email: string;
          full_name?: string | null;
          id: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          email?: string;
          full_name?: string | null;
          id?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      question_block_versions: {
        Row: {
          block_id: string;
          created_at: string;
          created_by: string | null;
          id: string;
          questions: Json;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          block_id: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          questions: Json;
          version: number;
        };
        Update: {
          block_id?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          questions?: Json;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "question_block_versions_block_id_fkey";
            columns: ["block_id"];
            isOneToOne: false;
            referencedRelation: "question_blocks";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "question_block_versions_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      question_blocks: {
        Row: {
          archived_at: string | null;
          created_at: string;
          created_by: string | null;
          current_version: number;
          description: string | null;
          id: string;
          name: string;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          archived_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          current_version?: number;
          description?: string | null;
          id?: string;
          name: string;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          archived_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          current_version?: number;
          description?: string | null;
          id?: string;
          name?: string;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "question_blocks_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "question_blocks_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      question_daily_stats: {
        Row: {
          answered: number;
          day: string;
          device: string;
          form_id: string;
          form_version_id: string;
          left_here: number;
          question_id: string;
          saw: number;
          skipped: number;
          time_buckets: number[];
        };
        ComputedFields: never;
        Insert: {
          answered?: number;
          day: string;
          device: string;
          form_id: string;
          form_version_id: string;
          left_here?: number;
          question_id: string;
          saw?: number;
          skipped?: number;
          time_buckets: number[];
        };
        Update: {
          answered?: number;
          day?: string;
          device?: string;
          form_id?: string;
          form_version_id?: string;
          left_here?: number;
          question_id?: string;
          saw?: number;
          skipped?: number;
          time_buckets?: number[];
        };
        Relationships: [
          {
            foreignKeyName: "question_daily_stats_form_version_id_fkey";
            columns: ["form_version_id"];
            isOneToOne: false;
            referencedRelation: "form_versions";
            referencedColumns: ["id"];
          },
        ];
      };
      quiz_attempts: {
        Row: {
          current_question_id: string | null;
          deadline_at: string | null;
          extra_factor: number;
          extra_link_id: string | null;
          extra_source: string | null;
          finalized_by: string | null;
          finalizing_at: string | null;
          finished_at: string | null;
          form_id: string;
          limits: Json;
          question_started: Json;
          response_id: string;
          started_at: string;
          status: string;
          tab_id: string | null;
          timed_out_questions: string[];
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          current_question_id?: string | null;
          deadline_at?: string | null;
          extra_factor?: number;
          extra_link_id?: string | null;
          extra_source?: string | null;
          finalized_by?: string | null;
          finalizing_at?: string | null;
          finished_at?: string | null;
          form_id: string;
          limits: Json;
          question_started?: Json;
          response_id: string;
          started_at?: string;
          status?: string;
          tab_id?: string | null;
          timed_out_questions?: string[];
          workspace_id: string;
        };
        Update: {
          current_question_id?: string | null;
          deadline_at?: string | null;
          extra_factor?: number;
          extra_link_id?: string | null;
          extra_source?: string | null;
          finalized_by?: string | null;
          finalizing_at?: string | null;
          finished_at?: string | null;
          form_id?: string;
          limits?: Json;
          question_started?: Json;
          response_id?: string;
          started_at?: string;
          status?: string;
          tab_id?: string | null;
          timed_out_questions?: string[];
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "quiz_attempts_extra_link_id_fkey";
            columns: ["extra_link_id"];
            isOneToOne: false;
            referencedRelation: "quiz_extra_time_links";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "quiz_attempts_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "quiz_attempts_response_id_fkey";
            columns: ["response_id"];
            isOneToOne: true;
            referencedRelation: "responses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "quiz_attempts_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      quiz_extra_time_links: {
        Row: {
          created_at: string;
          created_by: string | null;
          factor: number;
          form_id: string;
          id: string;
          label: string;
          response_id: string | null;
          revoked_at: string | null;
          token_hash: string;
          used_at: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          factor: number;
          form_id: string;
          id?: string;
          label: string;
          response_id?: string | null;
          revoked_at?: string | null;
          token_hash: string;
          used_at?: string | null;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          factor?: number;
          form_id?: string;
          id?: string;
          label?: string;
          response_id?: string | null;
          revoked_at?: string | null;
          token_hash?: string;
          used_at?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "quiz_extra_time_links_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "quiz_extra_time_links_response_id_fkey";
            columns: ["response_id"];
            isOneToOne: false;
            referencedRelation: "responses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "quiz_extra_time_links_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      rate_limits: {
        Row: {
          count: number;
          key: string;
          window_start: string;
        };
        ComputedFields: never;
        Insert: {
          count: number;
          key: string;
          window_start: string;
        };
        Update: {
          count?: number;
          key?: string;
          window_start?: string;
        };
        Relationships: [];
      };
      recovery_contacts: {
        Row: {
          consent_mode: string;
          consent_text: string;
          country: string | null;
          created_at: string;
          email: string;
          email_hash: string;
          form_id: string;
          id: string;
          is_test: boolean;
          last_active_at: string;
          recovered_at: string | null;
          recovered_response_id: string | null;
          response_id: string;
          status: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          consent_mode: string;
          consent_text: string;
          country?: string | null;
          created_at?: string;
          email: string;
          email_hash: string;
          form_id: string;
          id?: string;
          is_test?: boolean;
          last_active_at?: string;
          recovered_at?: string | null;
          recovered_response_id?: string | null;
          response_id: string;
          status?: string;
          workspace_id: string;
        };
        Update: {
          consent_mode?: string;
          consent_text?: string;
          country?: string | null;
          created_at?: string;
          email?: string;
          email_hash?: string;
          form_id?: string;
          id?: string;
          is_test?: boolean;
          last_active_at?: string;
          recovered_at?: string | null;
          recovered_response_id?: string | null;
          response_id?: string;
          status?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "recovery_contacts_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recovery_contacts_recovered_response_id_fkey";
            columns: ["recovered_response_id"];
            isOneToOne: false;
            referencedRelation: "responses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recovery_contacts_response_id_fkey";
            columns: ["response_id"];
            isOneToOne: true;
            referencedRelation: "responses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recovery_contacts_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      recovery_emails: {
        Row: {
          attempts: number;
          clicked_at: string | null;
          contact_id: string;
          created_at: string;
          form_id: string;
          id: string;
          link_expires_at: string | null;
          locked_until: string | null;
          next_attempt_at: string;
          provider_message_id: string | null;
          scheduled_for: string;
          sent_at: string | null;
          seq: number;
          skip_reason: string | null;
          status: string;
          via: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          clicked_at?: string | null;
          contact_id: string;
          created_at?: string;
          form_id: string;
          id?: string;
          link_expires_at?: string | null;
          locked_until?: string | null;
          next_attempt_at?: string;
          provider_message_id?: string | null;
          scheduled_for: string;
          sent_at?: string | null;
          seq: number;
          skip_reason?: string | null;
          status?: string;
          via?: string | null;
          workspace_id: string;
        };
        Update: {
          attempts?: number;
          clicked_at?: string | null;
          contact_id?: string;
          created_at?: string;
          form_id?: string;
          id?: string;
          link_expires_at?: string | null;
          locked_until?: string | null;
          next_attempt_at?: string;
          provider_message_id?: string | null;
          scheduled_for?: string;
          sent_at?: string | null;
          seq?: number;
          skip_reason?: string | null;
          status?: string;
          via?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "recovery_emails_contact_id_fkey";
            columns: ["contact_id"];
            isOneToOne: false;
            referencedRelation: "recovery_contacts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recovery_emails_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recovery_emails_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      recovery_optouts: {
        Row: {
          created_at: string;
          email_hash: string;
          form_id: string | null;
          id: number;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          email_hash: string;
          form_id?: string | null;
          id?: number;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          email_hash?: string;
          form_id?: string | null;
          id?: number;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "recovery_optouts_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recovery_optouts_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      recovery_settings: {
        Row: {
          consent_mode: string;
          delay_minutes: number;
          email_question_id: string | null;
          enabled: boolean;
          excluded_question_ids: string[];
          form_id: string;
          link_days: number;
          message: string | null;
          notice_text: string | null;
          second_after_hours: number | null;
          subject: string | null;
          tickbox_text: string | null;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          consent_mode?: string;
          delay_minutes?: number;
          email_question_id?: string | null;
          enabled?: boolean;
          excluded_question_ids?: string[];
          form_id: string;
          link_days?: number;
          message?: string | null;
          notice_text?: string | null;
          second_after_hours?: number | null;
          subject?: string | null;
          tickbox_text?: string | null;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          consent_mode?: string;
          delay_minutes?: number;
          email_question_id?: string | null;
          enabled?: boolean;
          excluded_question_ids?: string[];
          form_id?: string;
          link_days?: number;
          message?: string | null;
          notice_text?: string | null;
          second_after_hours?: number | null;
          subject?: string | null;
          tickbox_text?: string | null;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "recovery_settings_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: true;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recovery_settings_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      report_cache: {
        Row: {
          cache_key: string;
          computed_at: string;
          payload: Json;
          report_id: string;
        };
        ComputedFields: never;
        Insert: {
          cache_key: string;
          computed_at?: string;
          payload: Json;
          report_id: string;
        };
        Update: {
          cache_key?: string;
          computed_at?: string;
          payload?: Json;
          report_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "report_cache_report_id_fkey";
            columns: ["report_id"];
            isOneToOne: false;
            referencedRelation: "reports";
            referencedColumns: ["id"];
          },
        ];
      };
      report_codes: {
        Row: {
          attempts: number;
          code_hash: string;
          email: string;
          expires_at: string;
          last_sent_at: string;
          report_id: string;
          sends: number;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          code_hash: string;
          email: string;
          expires_at: string;
          last_sent_at?: string;
          report_id: string;
          sends?: number;
        };
        Update: {
          attempts?: number;
          code_hash?: string;
          email?: string;
          expires_at?: string;
          last_sent_at?: string;
          report_id?: string;
          sends?: number;
        };
        Relationships: [
          {
            foreignKeyName: "report_codes_report_id_fkey";
            columns: ["report_id"];
            isOneToOne: false;
            referencedRelation: "reports";
            referencedColumns: ["id"];
          },
        ];
      };
      report_views: {
        Row: {
          country: string | null;
          id: number;
          report_id: string;
          viewed_at: string;
        };
        ComputedFields: never;
        Insert: {
          country?: string | null;
          id?: never;
          report_id: string;
          viewed_at?: string;
        };
        Update: {
          country?: string | null;
          id?: never;
          report_id?: string;
          viewed_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "report_views_report_id_fkey";
            columns: ["report_id"];
            isOneToOne: false;
            referencedRelation: "reports";
            referencedColumns: ["id"];
          },
        ];
      };
      reports: {
        Row: {
          access: string;
          allowed_emails: string[] | null;
          config: Json;
          created_at: string;
          created_by: string | null;
          expires_at: string | null;
          form_id: string;
          id: string;
          password_hash: string | null;
          revoked_at: string | null;
          slug: string;
          title: string;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          access?: string;
          allowed_emails?: string[] | null;
          config: Json;
          created_at?: string;
          created_by?: string | null;
          expires_at?: string | null;
          form_id: string;
          id?: string;
          password_hash?: string | null;
          revoked_at?: string | null;
          slug: string;
          title: string;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          access?: string;
          allowed_emails?: string[] | null;
          config?: Json;
          created_at?: string;
          created_by?: string | null;
          expires_at?: string | null;
          form_id?: string;
          id?: string;
          password_hash?: string | null;
          revoked_at?: string | null;
          slug?: string;
          title?: string;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "reports_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reports_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reports_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      response_comments: {
        Row: {
          author_id: string | null;
          body: string;
          created_at: string;
          id: string;
          response_id: string;
        };
        ComputedFields: never;
        Insert: {
          author_id?: string | null;
          body: string;
          created_at?: string;
          id?: string;
          response_id: string;
        };
        Update: {
          author_id?: string | null;
          body?: string;
          created_at?: string;
          id?: string;
          response_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "response_comments_author_id_fkey";
            columns: ["author_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "response_comments_response_id_fkey";
            columns: ["response_id"];
            isOneToOne: false;
            referencedRelation: "responses";
            referencedColumns: ["id"];
          },
        ];
      };
      response_documents: {
        Row: {
          document_id: string;
          emailed_at: string | null;
          id: string;
          issued_at: string;
          number: number;
          response_id: string;
        };
        ComputedFields: never;
        Insert: {
          document_id: string;
          emailed_at?: string | null;
          id?: string;
          issued_at?: string;
          number: number;
          response_id: string;
        };
        Update: {
          document_id?: string;
          emailed_at?: string | null;
          id?: string;
          issued_at?: string;
          number?: number;
          response_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "response_documents_document_id_fkey";
            columns: ["document_id"];
            isOneToOne: false;
            referencedRelation: "form_documents";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "response_documents_response_id_fkey";
            columns: ["response_id"];
            isOneToOne: false;
            referencedRelation: "responses";
            referencedColumns: ["id"];
          },
        ];
      };
      response_enrichments: {
        Row: {
          attempts: number;
          company_industry: string | null;
          company_size: string | null;
          created_at: string;
          data: Json | null;
          domain: string | null;
          finished_at: string | null;
          form_id: string;
          next_attempt_at: string;
          reason: string | null;
          refresh: boolean;
          response_id: string;
          source: string | null;
          status: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          company_industry?: never;
          company_size?: never;
          created_at?: string;
          data?: Json | null;
          domain?: string | null;
          finished_at?: string | null;
          form_id: string;
          next_attempt_at?: string;
          reason?: string | null;
          refresh?: boolean;
          response_id: string;
          source?: string | null;
          status: string;
          workspace_id: string;
        };
        Update: {
          attempts?: number;
          company_industry?: never;
          company_size?: never;
          created_at?: string;
          data?: Json | null;
          domain?: string | null;
          finished_at?: string | null;
          form_id?: string;
          next_attempt_at?: string;
          reason?: string | null;
          refresh?: boolean;
          response_id?: string;
          source?: string | null;
          status?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "response_enrichments_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "response_enrichments_response_id_fkey";
            columns: ["response_id"];
            isOneToOne: true;
            referencedRelation: "responses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "response_enrichments_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      response_events: {
        Row: {
          actor_id: string | null;
          created_at: string;
          detail: Json;
          id: number;
          kind: string;
          outcome: string;
          response_id: string;
        };
        ComputedFields: never;
        Insert: {
          actor_id?: string | null;
          created_at?: string;
          detail?: Json;
          id?: never;
          kind: string;
          outcome?: string;
          response_id: string;
        };
        Update: {
          actor_id?: string | null;
          created_at?: string;
          detail?: Json;
          id?: never;
          kind?: string;
          outcome?: string;
          response_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "response_events_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "response_events_response_id_fkey";
            columns: ["response_id"];
            isOneToOne: false;
            referencedRelation: "responses";
            referencedColumns: ["id"];
          },
        ];
      };
      response_fingerprints: {
        Row: {
          created_at: string;
          fingerprint: string;
          form_id: string;
          kind: string;
          response_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          fingerprint: string;
          form_id: string;
          kind: string;
          response_id: string;
        };
        Update: {
          created_at?: string;
          fingerprint?: string;
          form_id?: string;
          kind?: string;
          response_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "response_fingerprints_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "response_fingerprints_response_id_fkey";
            columns: ["response_id"];
            isOneToOne: false;
            referencedRelation: "responses";
            referencedColumns: ["id"];
          },
        ];
      };
      response_followups: {
        Row: {
          answer: string | null;
          answered_at: string | null;
          created_at: string;
          id: string;
          prompt: string;
          question_id: string;
          response_id: string;
        };
        ComputedFields: never;
        Insert: {
          answer?: string | null;
          answered_at?: string | null;
          created_at?: string;
          id?: string;
          prompt: string;
          question_id: string;
          response_id: string;
        };
        Update: {
          answer?: string | null;
          answered_at?: string | null;
          created_at?: string;
          id?: string;
          prompt?: string;
          question_id?: string;
          response_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "response_followups_response_id_fkey";
            columns: ["response_id"];
            isOneToOne: false;
            referencedRelation: "responses";
            referencedColumns: ["id"];
          },
        ];
      };
      response_insights: {
        Row: {
          analyzed_at: string;
          form_id: string;
          lead_reason: string | null;
          lead_score: number | null;
          response_id: string;
          sentiment: string | null;
          tags: string[];
        };
        ComputedFields: never;
        Insert: {
          analyzed_at?: string;
          form_id: string;
          lead_reason?: string | null;
          lead_score?: number | null;
          response_id: string;
          sentiment?: string | null;
          tags?: string[];
        };
        Update: {
          analyzed_at?: string;
          form_id?: string;
          lead_reason?: string | null;
          lead_score?: number | null;
          response_id?: string;
          sentiment?: string | null;
          tags?: string[];
        };
        Relationships: [
          {
            foreignKeyName: "response_insights_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "response_insights_response_id_fkey";
            columns: ["response_id"];
            isOneToOne: true;
            referencedRelation: "responses";
            referencedColumns: ["id"];
          },
        ];
      };
      response_numbers: {
        Row: {
          form_id: string;
          number: number;
          response_id: string;
        };
        ComputedFields: never;
        Insert: {
          form_id: string;
          number: number;
          response_id: string;
        };
        Update: {
          form_id?: string;
          number?: number;
          response_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "response_numbers_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "response_numbers_response_id_fkey";
            columns: ["response_id"];
            isOneToOne: true;
            referencedRelation: "responses";
            referencedColumns: ["id"];
          },
        ];
      };
      response_orders: {
        Row: {
          created_at: string;
          currency: string;
          form_id: string;
          lines: Json;
          response_id: string;
          total_amount: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          currency: string;
          form_id: string;
          lines: Json;
          response_id: string;
          total_amount: number;
        };
        Update: {
          created_at?: string;
          currency?: string;
          form_id?: string;
          lines?: Json;
          response_id?: string;
          total_amount?: number;
        };
        Relationships: [
          {
            foreignKeyName: "response_orders_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "response_orders_response_id_fkey";
            columns: ["response_id"];
            isOneToOne: true;
            referencedRelation: "responses";
            referencedColumns: ["id"];
          },
        ];
      };
      response_versions: {
        Row: {
          answers: Json;
          changed_by: string;
          created_at: string;
          member_id: string | null;
          response_id: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          answers: Json;
          changed_by: string;
          created_at?: string;
          member_id?: string | null;
          response_id: string;
          version: number;
        };
        Update: {
          answers?: Json;
          changed_by?: string;
          created_at?: string;
          member_id?: string | null;
          response_id?: string;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "response_versions_response_id_fkey";
            columns: ["response_id"];
            isOneToOne: false;
            referencedRelation: "responses";
            referencedColumns: ["id"];
          },
        ];
      };
      responses: {
        Row: {
          approval_decided_at: string | null;
          approval_flow_version: number | null;
          approval_round: number;
          approval_status: string;
          approval_status_token_hash: string | null;
          approval_step: number | null;
          assignee_id: string | null;
          badges: string[] | null;
          calculations: Json;
          captcha_verified_at: string | null;
          client_revision: number;
          completed_at: string | null;
          created_at: string;
          edit_count: number;
          edit_expires_at: string | null;
          edit_token_hash: string | null;
          edits_disabled: boolean;
          embedded: boolean;
          encrypted_payload: Json | null;
          encrypted_question_ids: string[] | null;
          ending_id: string | null;
          experiment_id: string | null;
          form_id: string;
          form_revision: string | null;
          form_version_id: string;
          game_points: number | null;
          hidden_fields: Json;
          id: string;
          idempotency_key: string | null;
          identity_email: string | null;
          import_id: string | null;
          is_preview: boolean;
          is_test: boolean;
          language: string | null;
          last_active_at: string;
          last_edited_at: string | null;
          last_question_id: string | null;
          lookup_calls: number;
          meta_consent: boolean | null;
          meta_consent_at: string | null;
          meta_consent_text_hash: string | null;
          meta_signals: Json | null;
          number: number | null;
          outcome_key: string | null;
          outcome_points: Json | null;
          outcome_scored_with: string | null;
          portal_edit_expires_at: string | null;
          portal_edit_token_hash: string | null;
          random_seed: string | null;
          recovered_by_email: boolean;
          referrer: string | null;
          review_status: string;
          seen_at: string | null;
          source_response_id: string | null;
          spam_suspected: boolean;
          starred_at: string | null;
          started_at: string;
          started_in_email: boolean;
          status: Database["public"]["Enums"]["response_status"];
          test_link_id: string | null;
          time_taken_ms: number | null;
          timed_out: boolean;
          utm_campaign: string | null;
          utm_content: string | null;
          utm_medium: string | null;
          utm_source: string | null;
          utm_term: string | null;
          variant: string | null;
          variant_test_id: string | null;
          version: number;
          visitor_id: string | null;
          write_protected: boolean;
        };
        ComputedFields: never;
        Insert: {
          approval_decided_at?: string | null;
          approval_flow_version?: number | null;
          approval_round?: number;
          approval_status?: string;
          approval_status_token_hash?: string | null;
          approval_step?: number | null;
          assignee_id?: string | null;
          badges?: string[] | null;
          calculations?: Json;
          captcha_verified_at?: string | null;
          client_revision?: number;
          completed_at?: string | null;
          created_at?: string;
          edit_count?: number;
          edit_expires_at?: string | null;
          edit_token_hash?: string | null;
          edits_disabled?: boolean;
          embedded?: boolean;
          encrypted_payload?: Json | null;
          encrypted_question_ids?: string[] | null;
          ending_id?: string | null;
          experiment_id?: string | null;
          form_id: string;
          form_revision?: string | null;
          form_version_id: string;
          game_points?: number | null;
          hidden_fields?: Json;
          id?: string;
          idempotency_key?: string | null;
          identity_email?: string | null;
          import_id?: string | null;
          is_preview?: boolean;
          is_test?: boolean;
          language?: string | null;
          last_active_at?: string;
          last_edited_at?: string | null;
          last_question_id?: string | null;
          lookup_calls?: number;
          meta_consent?: boolean | null;
          meta_consent_at?: string | null;
          meta_consent_text_hash?: string | null;
          meta_signals?: Json | null;
          number?: number | null;
          outcome_key?: string | null;
          outcome_points?: Json | null;
          outcome_scored_with?: string | null;
          portal_edit_expires_at?: string | null;
          portal_edit_token_hash?: string | null;
          random_seed?: string | null;
          recovered_by_email?: boolean;
          referrer?: string | null;
          review_status?: string;
          seen_at?: string | null;
          source_response_id?: string | null;
          spam_suspected?: boolean;
          starred_at?: string | null;
          started_at?: string;
          started_in_email?: boolean;
          status?: Database["public"]["Enums"]["response_status"];
          test_link_id?: string | null;
          time_taken_ms?: number | null;
          timed_out?: boolean;
          utm_campaign?: string | null;
          utm_content?: string | null;
          utm_medium?: string | null;
          utm_source?: string | null;
          utm_term?: string | null;
          variant?: string | null;
          variant_test_id?: string | null;
          version?: number;
          visitor_id?: string | null;
          write_protected?: boolean;
        };
        Update: {
          approval_decided_at?: string | null;
          approval_flow_version?: number | null;
          approval_round?: number;
          approval_status?: string;
          approval_status_token_hash?: string | null;
          approval_step?: number | null;
          assignee_id?: string | null;
          badges?: string[] | null;
          calculations?: Json;
          captcha_verified_at?: string | null;
          client_revision?: number;
          completed_at?: string | null;
          created_at?: string;
          edit_count?: number;
          edit_expires_at?: string | null;
          edit_token_hash?: string | null;
          edits_disabled?: boolean;
          embedded?: boolean;
          encrypted_payload?: Json | null;
          encrypted_question_ids?: string[] | null;
          ending_id?: string | null;
          experiment_id?: string | null;
          form_id?: string;
          form_revision?: string | null;
          form_version_id?: string;
          game_points?: number | null;
          hidden_fields?: Json;
          id?: string;
          idempotency_key?: string | null;
          identity_email?: string | null;
          import_id?: string | null;
          is_preview?: boolean;
          is_test?: boolean;
          language?: string | null;
          last_active_at?: string;
          last_edited_at?: string | null;
          last_question_id?: string | null;
          lookup_calls?: number;
          meta_consent?: boolean | null;
          meta_consent_at?: string | null;
          meta_consent_text_hash?: string | null;
          meta_signals?: Json | null;
          number?: number | null;
          outcome_key?: string | null;
          outcome_points?: Json | null;
          outcome_scored_with?: string | null;
          portal_edit_expires_at?: string | null;
          portal_edit_token_hash?: string | null;
          random_seed?: string | null;
          recovered_by_email?: boolean;
          referrer?: string | null;
          review_status?: string;
          seen_at?: string | null;
          source_response_id?: string | null;
          spam_suspected?: boolean;
          starred_at?: string | null;
          started_at?: string;
          started_in_email?: boolean;
          status?: Database["public"]["Enums"]["response_status"];
          test_link_id?: string | null;
          time_taken_ms?: number | null;
          timed_out?: boolean;
          utm_campaign?: string | null;
          utm_content?: string | null;
          utm_medium?: string | null;
          utm_source?: string | null;
          utm_term?: string | null;
          variant?: string | null;
          variant_test_id?: string | null;
          version?: number;
          visitor_id?: string | null;
          write_protected?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "responses_assignee_id_fkey";
            columns: ["assignee_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "responses_experiment_id_fkey";
            columns: ["experiment_id"];
            isOneToOne: false;
            referencedRelation: "experiments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "responses_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "responses_form_version_id_fkey";
            columns: ["form_version_id"];
            isOneToOne: false;
            referencedRelation: "form_versions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "responses_import_id_fkey";
            columns: ["import_id"];
            isOneToOne: false;
            referencedRelation: "imports";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "responses_test_link_id_fkey";
            columns: ["test_link_id"];
            isOneToOne: false;
            referencedRelation: "form_test_links";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "responses_variant_test_id_fkey";
            columns: ["variant_test_id"];
            isOneToOne: false;
            referencedRelation: "variant_tests";
            referencedColumns: ["id"];
          },
        ];
      };
      resume_tokens: {
        Row: {
          created_at: string;
          expires_at: string;
          recovery_email_id: string | null;
          response_id: string;
          revoked_at: string | null;
          token_hash: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          expires_at?: string;
          recovery_email_id?: string | null;
          response_id: string;
          revoked_at?: string | null;
          token_hash: string;
        };
        Update: {
          created_at?: string;
          expires_at?: string;
          recovery_email_id?: string | null;
          response_id?: string;
          revoked_at?: string | null;
          token_hash?: string;
        };
        Relationships: [
          {
            foreignKeyName: "resume_tokens_recovery_email_id_fkey";
            columns: ["recovery_email_id"];
            isOneToOne: false;
            referencedRelation: "recovery_emails";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "resume_tokens_response_id_fkey";
            columns: ["response_id"];
            isOneToOne: false;
            referencedRelation: "responses";
            referencedColumns: ["id"];
          },
        ];
      };
      reward_codes: {
        Row: {
          code: string;
          id: number;
          play_id: string | null;
          prize_id: string;
          used_at: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          code: string;
          id?: never;
          play_id?: string | null;
          prize_id: string;
          used_at?: string | null;
          workspace_id: string;
        };
        Update: {
          code?: string;
          id?: never;
          play_id?: string | null;
          prize_id?: string;
          used_at?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "reward_codes_prize_id_fkey";
            columns: ["prize_id"];
            isOneToOne: false;
            referencedRelation: "reward_prizes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reward_codes_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      reward_games: {
        Row: {
          age_check: boolean;
          created_at: string;
          ends_at: string | null;
          form_id: string;
          id: string;
          kind: string | null;
          legal_ack_at: string | null;
          legal_ack_by: string | null;
          legal_ack_name: string | null;
          limit_by: string;
          live_at: string | null;
          points: Json;
          promoter_address: string | null;
          promoter_name: string | null;
          salt: string;
          terms_url: string | null;
          updated_at: string;
          updated_by: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          age_check?: boolean;
          created_at?: string;
          ends_at?: string | null;
          form_id: string;
          id?: string;
          kind?: string | null;
          legal_ack_at?: string | null;
          legal_ack_by?: string | null;
          legal_ack_name?: string | null;
          limit_by?: string;
          live_at?: string | null;
          points?: Json;
          promoter_address?: string | null;
          promoter_name?: string | null;
          salt?: string;
          terms_url?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          workspace_id: string;
        };
        Update: {
          age_check?: boolean;
          created_at?: string;
          ends_at?: string | null;
          form_id?: string;
          id?: string;
          kind?: string | null;
          legal_ack_at?: string | null;
          legal_ack_by?: string | null;
          legal_ack_name?: string | null;
          limit_by?: string;
          live_at?: string | null;
          points?: Json;
          promoter_address?: string | null;
          promoter_name?: string | null;
          salt?: string;
          terms_url?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "reward_games_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: true;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reward_games_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      reward_plays: {
        Row: {
          browser_hash: string | null;
          code: string | null;
          created_at: string;
          drawn: number;
          email_hash: string | null;
          form_id: string;
          game_id: string;
          id: string;
          is_no_prize: boolean;
          is_test: boolean;
          kind: string;
          odds: Json;
          prize_id: string | null;
          prize_label: string;
          response_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          browser_hash?: string | null;
          code?: string | null;
          created_at?: string;
          drawn: number;
          email_hash?: string | null;
          form_id: string;
          game_id: string;
          id?: string;
          is_no_prize?: boolean;
          is_test?: boolean;
          kind: string;
          odds: Json;
          prize_id?: string | null;
          prize_label: string;
          response_id: string;
          workspace_id: string;
        };
        Update: {
          browser_hash?: string | null;
          code?: string | null;
          created_at?: string;
          drawn?: number;
          email_hash?: string | null;
          form_id?: string;
          game_id?: string;
          id?: string;
          is_no_prize?: boolean;
          is_test?: boolean;
          kind?: string;
          odds?: Json;
          prize_id?: string | null;
          prize_label?: string;
          response_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "reward_plays_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reward_plays_game_id_fkey";
            columns: ["game_id"];
            isOneToOne: false;
            referencedRelation: "reward_games";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reward_plays_prize_id_fkey";
            columns: ["prize_id"];
            isOneToOne: false;
            referencedRelation: "reward_prizes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reward_plays_response_id_fkey";
            columns: ["response_id"];
            isOneToOne: true;
            referencedRelation: "responses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reward_plays_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      reward_prizes: {
        Row: {
          chance_bp: number;
          code_mode: string;
          fixed_code: string | null;
          game_id: string;
          given: number;
          id: string;
          is_no_prize: boolean;
          label: string;
          out_at: string | null;
          out_notified_at: string | null;
          position: number;
          stock: number | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          chance_bp: number;
          code_mode?: string;
          fixed_code?: string | null;
          game_id: string;
          given?: number;
          id?: string;
          is_no_prize?: boolean;
          label: string;
          out_at?: string | null;
          out_notified_at?: string | null;
          position: number;
          stock?: number | null;
          workspace_id: string;
        };
        Update: {
          chance_bp?: number;
          code_mode?: string;
          fixed_code?: string | null;
          game_id?: string;
          given?: number;
          id?: string;
          is_no_prize?: boolean;
          label?: string;
          out_at?: string | null;
          out_notified_at?: string | null;
          position?: number;
          stock?: number | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "reward_prizes_game_id_fkey";
            columns: ["game_id"];
            isOneToOne: false;
            referencedRelation: "reward_games";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reward_prizes_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      scim_tokens: {
        Row: {
          created_at: string;
          created_by: string | null;
          last_used_at: string | null;
          prefix: string;
          token_hash: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          last_used_at?: string | null;
          prefix: string;
          token_hash: string;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          last_used_at?: string | null;
          prefix?: string;
          token_hash?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "scim_tokens_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "scim_tokens_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: true;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      scim_users: {
        Row: {
          active: boolean;
          created_at: string;
          display_name: string | null;
          email: string;
          external_id: string | null;
          id: string;
          updated_at: string;
          user_id: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          created_at?: string;
          display_name?: string | null;
          email: string;
          external_id?: string | null;
          id?: string;
          updated_at?: string;
          user_id?: string | null;
          workspace_id: string;
        };
        Update: {
          active?: boolean;
          created_at?: string;
          display_name?: string | null;
          email?: string;
          external_id?: string | null;
          id?: string;
          updated_at?: string;
          user_id?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "scim_users_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "scim_users_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      send_daily_usage: {
        Row: {
          day: string;
          sent: number;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          day: string;
          sent?: number;
          workspace_id: string;
        };
        Update: {
          day?: string;
          sent?: number;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "send_daily_usage_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      sheets_connections: {
        Row: {
          created_at: string;
          disconnected_at: string | null;
          enabled: boolean;
          encrypted_tokens: Json;
          form_id: string;
          id: string;
          spreadsheet_id: string | null;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          disconnected_at?: string | null;
          enabled?: boolean;
          encrypted_tokens: Json;
          form_id: string;
          id?: string;
          spreadsheet_id?: string | null;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          disconnected_at?: string | null;
          enabled?: boolean;
          encrypted_tokens?: Json;
          form_id?: string;
          id?: string;
          spreadsheet_id?: string | null;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sheets_connections_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: true;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sheets_connections_form_workspace_fkey";
            columns: ["form_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "sheets_connections_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      sheets_sync_log: {
        Row: {
          action: string;
          attempt_count: number;
          connection_id: string;
          created_at: string;
          id: string;
          last_error: string | null;
          next_attempt_at: string;
          response_id: string | null;
          sheet_range: string | null;
          status: Database["public"]["Enums"]["sheets_sync_status"];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          action?: string;
          attempt_count?: number;
          connection_id: string;
          created_at?: string;
          id?: string;
          last_error?: string | null;
          next_attempt_at?: string;
          response_id?: string | null;
          sheet_range?: string | null;
          status?: Database["public"]["Enums"]["sheets_sync_status"];
          updated_at?: string;
        };
        Update: {
          action?: string;
          attempt_count?: number;
          connection_id?: string;
          created_at?: string;
          id?: string;
          last_error?: string | null;
          next_attempt_at?: string;
          response_id?: string | null;
          sheet_range?: string | null;
          status?: Database["public"]["Enums"]["sheets_sync_status"];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sheets_sync_log_connection_id_fkey";
            columns: ["connection_id"];
            isOneToOne: false;
            referencedRelation: "sheets_connections";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sheets_sync_log_response_id_fkey";
            columns: ["response_id"];
            isOneToOne: false;
            referencedRelation: "responses";
            referencedColumns: ["id"];
          },
        ];
      };
      signature_audit_events: {
        Row: {
          at: string;
          detail: string | null;
          event: string;
          id: number;
          ip: unknown;
          prev_hash: string | null;
          request_id: string;
          row_hash: string;
          signer_id: string | null;
          user_agent: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          at?: string;
          detail?: string | null;
          event: string;
          id?: number;
          ip?: unknown;
          prev_hash?: string | null;
          request_id: string;
          row_hash: string;
          signer_id?: string | null;
          user_agent?: string | null;
          workspace_id: string;
        };
        Update: {
          at?: string;
          detail?: string | null;
          event?: string;
          id?: number;
          ip?: unknown;
          prev_hash?: string | null;
          request_id?: string;
          row_hash?: string;
          signer_id?: string | null;
          user_agent?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "signature_audit_events_request_id_fkey";
            columns: ["request_id"];
            isOneToOne: false;
            referencedRelation: "signature_requests";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "signature_audit_events_signer_id_fkey";
            columns: ["signer_id"];
            isOneToOne: false;
            referencedRelation: "signers";
            referencedColumns: ["id"];
          },
        ];
      };
      signature_requests: {
        Row: {
          attempts: number;
          audit_count: number;
          audit_last_hash: string | null;
          automation_run_id: string | null;
          completed_at: string | null;
          copies_sent_at: string | null;
          created_at: string;
          created_by: string | null;
          drive_file_id: string | null;
          error: string | null;
          expires_at: string;
          fields: Json;
          form_id: string;
          generated_document_id: string | null;
          id: string;
          is_test: boolean;
          locked_until: string | null;
          made_by: string;
          next_attempt_at: string;
          original_path: string | null;
          original_sha256: string | null;
          page_count: number | null;
          pause_reason: string | null;
          response_id: string | null;
          sealed_at: string | null;
          sealed_bytes: number | null;
          sealed_path: string | null;
          sealed_sha256: string | null;
          settings: Json;
          source_kind: string;
          source_ref: string | null;
          status: string;
          title: string;
          void_reason: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          audit_count?: number;
          audit_last_hash?: string | null;
          automation_run_id?: string | null;
          completed_at?: string | null;
          copies_sent_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          drive_file_id?: string | null;
          error?: string | null;
          expires_at: string;
          fields?: Json;
          form_id: string;
          generated_document_id?: string | null;
          id?: string;
          is_test?: boolean;
          locked_until?: string | null;
          made_by: string;
          next_attempt_at?: string;
          original_path?: string | null;
          original_sha256?: string | null;
          page_count?: number | null;
          pause_reason?: string | null;
          response_id?: string | null;
          sealed_at?: string | null;
          sealed_bytes?: number | null;
          sealed_path?: string | null;
          sealed_sha256?: string | null;
          settings?: Json;
          source_kind: string;
          source_ref?: string | null;
          status?: string;
          title: string;
          void_reason?: string | null;
          workspace_id: string;
        };
        Update: {
          attempts?: number;
          audit_count?: number;
          audit_last_hash?: string | null;
          automation_run_id?: string | null;
          completed_at?: string | null;
          copies_sent_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          drive_file_id?: string | null;
          error?: string | null;
          expires_at?: string;
          fields?: Json;
          form_id?: string;
          generated_document_id?: string | null;
          id?: string;
          is_test?: boolean;
          locked_until?: string | null;
          made_by?: string;
          next_attempt_at?: string;
          original_path?: string | null;
          original_sha256?: string | null;
          page_count?: number | null;
          pause_reason?: string | null;
          response_id?: string | null;
          sealed_at?: string | null;
          sealed_bytes?: number | null;
          sealed_path?: string | null;
          sealed_sha256?: string | null;
          settings?: Json;
          source_kind?: string;
          source_ref?: string | null;
          status?: string;
          title?: string;
          void_reason?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "signature_requests_automation_run_fk";
            columns: ["automation_run_id"];
            isOneToOne: false;
            referencedRelation: "automation_runs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "signature_requests_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "signature_requests_generated_document_id_fkey";
            columns: ["generated_document_id"];
            isOneToOne: false;
            referencedRelation: "generated_documents";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "signature_requests_response_id_fkey";
            columns: ["response_id"];
            isOneToOne: false;
            referencedRelation: "responses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "signature_requests_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      signers: {
        Row: {
          code_expires_at: string | null;
          code_hash: string | null;
          code_ok_at: string | null;
          code_tries: number;
          decline_reason: string | null;
          email: string;
          id: string;
          initials_png: string | null;
          is_respondent: boolean;
          label: string | null;
          last_message_id: string | null;
          name: string;
          next_reminder_at: string | null;
          on_ending: boolean;
          opened_at: string | null;
          position: number;
          reminders_sent: number;
          request_id: string;
          sent_at: string | null;
          sign_ip: unknown;
          sign_user_agent: string | null;
          signature_kind: string | null;
          signature_png: string | null;
          signature_svg: string | null;
          signed_at: string | null;
          slot: number;
          status: string;
          token_hash: string | null;
          token_version: number;
          values: Json | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          code_expires_at?: string | null;
          code_hash?: string | null;
          code_ok_at?: string | null;
          code_tries?: number;
          decline_reason?: string | null;
          email: string;
          id?: string;
          initials_png?: string | null;
          is_respondent?: boolean;
          label?: string | null;
          last_message_id?: string | null;
          name: string;
          next_reminder_at?: string | null;
          on_ending?: boolean;
          opened_at?: string | null;
          position: number;
          reminders_sent?: number;
          request_id: string;
          sent_at?: string | null;
          sign_ip?: unknown;
          sign_user_agent?: string | null;
          signature_kind?: string | null;
          signature_png?: string | null;
          signature_svg?: string | null;
          signed_at?: string | null;
          slot: number;
          status?: string;
          token_hash?: string | null;
          token_version?: number;
          values?: Json | null;
          workspace_id: string;
        };
        Update: {
          code_expires_at?: string | null;
          code_hash?: string | null;
          code_ok_at?: string | null;
          code_tries?: number;
          decline_reason?: string | null;
          email?: string;
          id?: string;
          initials_png?: string | null;
          is_respondent?: boolean;
          label?: string | null;
          last_message_id?: string | null;
          name?: string;
          next_reminder_at?: string | null;
          on_ending?: boolean;
          opened_at?: string | null;
          position?: number;
          reminders_sent?: number;
          request_id?: string;
          sent_at?: string | null;
          sign_ip?: unknown;
          sign_user_agent?: string | null;
          signature_kind?: string | null;
          signature_png?: string | null;
          signature_svg?: string | null;
          signed_at?: string | null;
          slot?: number;
          status?: string;
          token_hash?: string | null;
          token_version?: number;
          values?: Json | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "signers_request_id_fkey";
            columns: ["request_id"];
            isOneToOne: false;
            referencedRelation: "signature_requests";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "signers_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      signup_sources: {
        Row: {
          created_at: string;
          first_published_at: string | null;
          heard_from: string | null;
          signup_referrer_domain: string | null;
          signup_source_form_id: string | null;
          signup_source_owner_id: string | null;
          signup_src: string | null;
          signup_template_slug: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          first_published_at?: string | null;
          heard_from?: string | null;
          signup_referrer_domain?: string | null;
          signup_source_form_id?: string | null;
          signup_source_owner_id?: string | null;
          signup_src?: string | null;
          signup_template_slug?: string | null;
          user_id: string;
        };
        Update: {
          created_at?: string;
          first_published_at?: string | null;
          heard_from?: string | null;
          signup_referrer_domain?: string | null;
          signup_source_form_id?: string | null;
          signup_source_owner_id?: string | null;
          signup_src?: string | null;
          signup_template_slug?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "signup_sources_signup_source_form_id_fkey";
            columns: ["signup_source_form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "signup_sources_signup_source_owner_id_fkey";
            columns: ["signup_source_owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "signup_sources_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: true;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      site_submissions: {
        Row: {
          created_at: string;
          email: string | null;
          emailed_at: string | null;
          fields: Json;
          handled_at: string | null;
          handled_by: string | null;
          id: string;
          kind: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          email?: string | null;
          emailed_at?: string | null;
          fields?: Json;
          handled_at?: string | null;
          handled_by?: string | null;
          id?: string;
          kind: string;
        };
        Update: {
          created_at?: string;
          email?: string | null;
          emailed_at?: string | null;
          fields?: Json;
          handled_at?: string | null;
          handled_by?: string | null;
          id?: string;
          kind?: string;
        };
        Relationships: [];
      };
      smtp_events: {
        Row: {
          at: string;
          email_id: string | null;
          id: number;
          kind: string;
          label: string | null;
          reply: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          at?: string;
          email_id?: string | null;
          id?: number;
          kind: string;
          label?: string | null;
          reply?: string | null;
          workspace_id: string;
        };
        Update: {
          at?: string;
          email_id?: string | null;
          id?: number;
          kind?: string;
          label?: string | null;
          reply?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "smtp_events_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      smtp_hourly: {
        Row: {
          hour: string;
          sent: number;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          hour: string;
          sent?: number;
          workspace_id: string;
        };
        Update: {
          hour?: string;
          sent?: number;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "smtp_hourly_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      smtp_retired_secrets: {
        Row: {
          delete_after: string;
          secret_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          delete_after: string;
          secret_id: string;
          workspace_id: string;
        };
        Update: {
          delete_after?: string;
          secret_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "smtp_retired_secrets_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      smtp_settings: {
        Row: {
          affected_fallback: number;
          affected_held: number;
          alerted_at: string | null;
          dkim_selector: string | null;
          dns_checked_at: string | null;
          dns_checks: Json | null;
          enabled: boolean;
          failing_since: string | null;
          fallback: string;
          from_address: string;
          from_name: string | null;
          host: string;
          hourly_limit: number;
          last_error: string | null;
          last_error_at: string | null;
          last_tested_at: string | null;
          last_tested_by: string | null;
          last_try_at: string | null;
          password_secret_id: string | null;
          port: number;
          reply_to: string | null;
          state: string;
          temp_failures: number;
          updated_at: string;
          updated_by: string | null;
          username: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          affected_fallback?: number;
          affected_held?: number;
          alerted_at?: string | null;
          dkim_selector?: string | null;
          dns_checked_at?: string | null;
          dns_checks?: Json | null;
          enabled?: boolean;
          failing_since?: string | null;
          fallback?: string;
          from_address: string;
          from_name?: string | null;
          host: string;
          hourly_limit?: number;
          last_error?: string | null;
          last_error_at?: string | null;
          last_tested_at?: string | null;
          last_tested_by?: string | null;
          last_try_at?: string | null;
          password_secret_id?: string | null;
          port: number;
          reply_to?: string | null;
          state?: string;
          temp_failures?: number;
          updated_at?: string;
          updated_by?: string | null;
          username: string;
          workspace_id: string;
        };
        Update: {
          affected_fallback?: number;
          affected_held?: number;
          alerted_at?: string | null;
          dkim_selector?: string | null;
          dns_checked_at?: string | null;
          dns_checks?: Json | null;
          enabled?: boolean;
          failing_since?: string | null;
          fallback?: string;
          from_address?: string;
          from_name?: string | null;
          host?: string;
          hourly_limit?: number;
          last_error?: string | null;
          last_error_at?: string | null;
          last_tested_at?: string | null;
          last_tested_by?: string | null;
          last_try_at?: string | null;
          password_secret_id?: string | null;
          port?: number;
          reply_to?: string | null;
          state?: string;
          temp_failures?: number;
          updated_at?: string;
          updated_by?: string | null;
          username?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "smtp_settings_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: true;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      step_sessions: {
        Row: {
          classic: boolean;
          device: string;
          ended_at: string | null;
          first_answer_at: string | null;
          form_id: string;
          form_version_id: string;
          id: string;
          last_question_id: string | null;
          last_seen_at: string;
          started_at: string;
        };
        ComputedFields: never;
        Insert: {
          classic?: boolean;
          device: string;
          ended_at?: string | null;
          first_answer_at?: string | null;
          form_id: string;
          form_version_id: string;
          id: string;
          last_question_id?: string | null;
          last_seen_at: string;
          started_at: string;
        };
        Update: {
          classic?: boolean;
          device?: string;
          ended_at?: string | null;
          first_answer_at?: string | null;
          form_id?: string;
          form_version_id?: string;
          id?: string;
          last_question_id?: string | null;
          last_seen_at?: string;
          started_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "step_sessions_form_version_id_fkey";
            columns: ["form_version_id"];
            isOneToOne: false;
            referencedRelation: "form_versions";
            referencedColumns: ["id"];
          },
        ];
      };
      step_visits: {
        Row: {
          active_ms: number;
          answered: boolean;
          question_id: string;
          session_id: string;
          skipped: boolean;
        };
        ComputedFields: never;
        Insert: {
          active_ms?: number;
          answered?: boolean;
          question_id: string;
          session_id: string;
          skipped?: boolean;
        };
        Update: {
          active_ms?: number;
          answered?: boolean;
          question_id?: string;
          session_id?: string;
          skipped?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "step_visits_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: false;
            referencedRelation: "step_sessions";
            referencedColumns: ["id"];
          },
        ];
      };
      survey_email_events: {
        Row: {
          created_at: string;
          event_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          event_id: string;
        };
        Update: {
          created_at?: string;
          event_id?: string;
        };
        Relationships: [];
      };
      survey_messages: {
        Row: {
          created_at: string;
          kind: string;
          message_id: string;
          recipient_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          kind: string;
          message_id: string;
          recipient_id: string;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          kind?: string;
          message_id?: string;
          recipient_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "survey_messages_recipient_id_fkey";
            columns: ["recipient_id"];
            isOneToOne: false;
            referencedRelation: "survey_send_recipients";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "survey_messages_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      survey_schedules: {
        Row: {
          created_at: string;
          created_by: string | null;
          email: Json;
          ends_on: string | null;
          first_question_in_email: boolean;
          form_id: string;
          id: string;
          link_days: number | null;
          list_id: string | null;
          locked_until: string | null;
          max_waves: number | null;
          missed_note: string | null;
          name: string;
          next_run_at: string | null;
          paused_reason: string | null;
          rule: Json;
          skip_recent_days: number | null;
          starts_on: string;
          status: string;
          time_zone: string;
          trend_kind: string | null;
          trend_question_id: string | null;
          updated_at: string;
          waves_sent: number;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          email?: Json;
          ends_on?: string | null;
          first_question_in_email?: boolean;
          form_id: string;
          id?: string;
          link_days?: number | null;
          list_id?: string | null;
          locked_until?: string | null;
          max_waves?: number | null;
          missed_note?: string | null;
          name: string;
          next_run_at?: string | null;
          paused_reason?: string | null;
          rule: Json;
          skip_recent_days?: number | null;
          starts_on: string;
          status?: string;
          time_zone: string;
          trend_kind?: string | null;
          trend_question_id?: string | null;
          updated_at?: string;
          waves_sent?: number;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          email?: Json;
          ends_on?: string | null;
          first_question_in_email?: boolean;
          form_id?: string;
          id?: string;
          link_days?: number | null;
          list_id?: string | null;
          locked_until?: string | null;
          max_waves?: number | null;
          missed_note?: string | null;
          name?: string;
          next_run_at?: string | null;
          paused_reason?: string | null;
          rule?: Json;
          skip_recent_days?: number | null;
          starts_on?: string;
          status?: string;
          time_zone?: string;
          trend_kind?: string | null;
          trend_question_id?: string | null;
          updated_at?: string;
          waves_sent?: number;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "survey_schedules_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "survey_schedules_list_id_fkey";
            columns: ["list_id"];
            isOneToOne: false;
            referencedRelation: "contact_lists";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "survey_schedules_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      survey_send_recipients: {
        Row: {
          attempts: number;
          completed_at: string | null;
          contact_id: string;
          id: string;
          inmail_answer: Json | null;
          last_change_at: string;
          last_reminder_at: string | null;
          locked_until: string | null;
          next_attempt_at: string;
          opened_at: string | null;
          provider_message_id: string | null;
          reminders_sent: number;
          response_id: string | null;
          send_id: string;
          sent_at: string | null;
          skip_reason: string | null;
          started_at: string | null;
          status: string;
          token_hash: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          completed_at?: string | null;
          contact_id: string;
          id?: string;
          inmail_answer?: Json | null;
          last_change_at?: string;
          last_reminder_at?: string | null;
          locked_until?: string | null;
          next_attempt_at?: string;
          opened_at?: string | null;
          provider_message_id?: string | null;
          reminders_sent?: number;
          response_id?: string | null;
          send_id: string;
          sent_at?: string | null;
          skip_reason?: string | null;
          started_at?: string | null;
          status?: string;
          token_hash?: string | null;
          workspace_id: string;
        };
        Update: {
          attempts?: number;
          completed_at?: string | null;
          contact_id?: string;
          id?: string;
          inmail_answer?: Json | null;
          last_change_at?: string;
          last_reminder_at?: string | null;
          locked_until?: string | null;
          next_attempt_at?: string;
          opened_at?: string | null;
          provider_message_id?: string | null;
          reminders_sent?: number;
          response_id?: string | null;
          send_id?: string;
          sent_at?: string | null;
          skip_reason?: string | null;
          started_at?: string | null;
          status?: string;
          token_hash?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "survey_send_recipients_contact_id_fkey";
            columns: ["contact_id"];
            isOneToOne: false;
            referencedRelation: "contacts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "survey_send_recipients_response_id_fkey";
            columns: ["response_id"];
            isOneToOne: false;
            referencedRelation: "responses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "survey_send_recipients_send_id_fkey";
            columns: ["send_id"];
            isOneToOne: false;
            referencedRelation: "survey_sends";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "survey_send_recipients_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      survey_sends: {
        Row: {
          auto_paused_at: string | null;
          created_at: string;
          created_by: string | null;
          email: Json;
          finished_at: string | null;
          first_question_in_email: boolean;
          form_id: string;
          id: string;
          links_close_at: string | null;
          list_id: string | null;
          manual_reminder_at: string | null;
          name: string;
          paused_reason: string | null;
          reminders_until: string | null;
          schedule_id: string | null;
          scheduled_at: string | null;
          started_at: string | null;
          status: string;
          time_zone: string;
          wave_no: number | null;
          window_end: number;
          window_start: number;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          auto_paused_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          email?: Json;
          finished_at?: string | null;
          first_question_in_email?: boolean;
          form_id: string;
          id?: string;
          links_close_at?: string | null;
          list_id?: string | null;
          manual_reminder_at?: string | null;
          name: string;
          paused_reason?: string | null;
          reminders_until?: string | null;
          schedule_id?: string | null;
          scheduled_at?: string | null;
          started_at?: string | null;
          status?: string;
          time_zone?: string;
          wave_no?: number | null;
          window_end?: number;
          window_start?: number;
          workspace_id: string;
        };
        Update: {
          auto_paused_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          email?: Json;
          finished_at?: string | null;
          first_question_in_email?: boolean;
          form_id?: string;
          id?: string;
          links_close_at?: string | null;
          list_id?: string | null;
          manual_reminder_at?: string | null;
          name?: string;
          paused_reason?: string | null;
          reminders_until?: string | null;
          schedule_id?: string | null;
          scheduled_at?: string | null;
          started_at?: string | null;
          status?: string;
          time_zone?: string;
          wave_no?: number | null;
          window_end?: number;
          window_start?: number;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "survey_sends_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "survey_sends_list_id_fkey";
            columns: ["list_id"];
            isOneToOne: false;
            referencedRelation: "contact_lists";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "survey_sends_schedule_fk";
            columns: ["schedule_id"];
            isOneToOne: false;
            referencedRelation: "survey_schedules";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "survey_sends_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      survey_suppressions: {
        Row: {
          created_at: string;
          email_hash: string;
          reason: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          email_hash: string;
          reason: string;
        };
        Update: {
          created_at?: string;
          email_hash?: string;
          reason?: string;
        };
        Relationships: [];
      };
      survey_wave_stats: {
        Row: {
          breakdown: Json | null;
          detractors: number;
          passives: number;
          promoters: number;
          responses: number;
          send_id: string;
          sent: number;
          skipped: number;
          trend_n: number;
          trend_value: number | null;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          breakdown?: Json | null;
          detractors?: number;
          passives?: number;
          promoters?: number;
          responses?: number;
          send_id: string;
          sent?: number;
          skipped?: number;
          trend_n?: number;
          trend_value?: number | null;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          breakdown?: Json | null;
          detractors?: number;
          passives?: number;
          promoters?: number;
          responses?: number;
          send_id?: string;
          sent?: number;
          skipped?: number;
          trend_n?: number;
          trend_value?: number | null;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "survey_wave_stats_send_id_fkey";
            columns: ["send_id"];
            isOneToOne: true;
            referencedRelation: "survey_sends";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "survey_wave_stats_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      templates: {
        Row: {
          category: string;
          created_at: string;
          description: string | null;
          estimated_minutes: number | null;
          featured: boolean;
          id: string;
          kind: string;
          preview: Json | null;
          published: boolean;
          question_count: number;
          requires: string[];
          schema: Json;
          seo: Json | null;
          slug: string | null;
          sort_order: number;
          subcategory: string | null;
          tags: string[];
          title: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          category: string;
          created_at?: string;
          description?: string | null;
          estimated_minutes?: number | null;
          featured?: boolean;
          id?: string;
          kind?: string;
          preview?: Json | null;
          published?: boolean;
          question_count?: number;
          requires?: string[];
          schema: Json;
          seo?: Json | null;
          slug?: string | null;
          sort_order?: number;
          subcategory?: string | null;
          tags?: string[];
          title: string;
          updated_at?: string;
        };
        Update: {
          category?: string;
          created_at?: string;
          description?: string | null;
          estimated_minutes?: number | null;
          featured?: boolean;
          id?: string;
          kind?: string;
          preview?: Json | null;
          published?: boolean;
          question_count?: number;
          requires?: string[];
          schema?: Json;
          seo?: Json | null;
          slug?: string | null;
          sort_order?: number;
          subcategory?: string | null;
          tags?: string[];
          title?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      translation_jobs: {
        Row: {
          created_at: string;
          created_by: string;
          credits_estimated: number;
          credits_used: number;
          done: number;
          finished_at: string | null;
          form_id: string;
          id: string;
          items: Json;
          langs: string[];
          lease_until: string | null;
          options: Json;
          progress: Json;
          status: string;
          stop_reason: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by: string;
          credits_estimated: number;
          credits_used?: number;
          done?: number;
          finished_at?: string | null;
          form_id: string;
          id?: string;
          items?: Json;
          langs: string[];
          lease_until?: string | null;
          options?: Json;
          progress?: Json;
          status: string;
          stop_reason?: string | null;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          credits_estimated?: number;
          credits_used?: number;
          done?: number;
          finished_at?: string | null;
          form_id?: string;
          id?: string;
          items?: Json;
          langs?: string[];
          lease_until?: string | null;
          options?: Json;
          progress?: Json;
          status?: string;
          stop_reason?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "translation_jobs_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "translation_jobs_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      trash_items: {
        Row: {
          deleted_at: string;
          deleted_by: string | null;
          deleted_by_name: string | null;
          folder_id: string | null;
          form_id: string | null;
          form_ids: string[];
          id: string;
          item_count: number;
          kind: string;
          name: string;
          unfinished_count: number;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          deleted_at?: string;
          deleted_by?: string | null;
          deleted_by_name?: string | null;
          folder_id?: string | null;
          form_id?: string | null;
          form_ids?: string[];
          id?: string;
          item_count?: number;
          kind: string;
          name: string;
          unfinished_count?: number;
          workspace_id: string;
        };
        Update: {
          deleted_at?: string;
          deleted_by?: string | null;
          deleted_by_name?: string | null;
          folder_id?: string | null;
          form_id?: string | null;
          form_ids?: string[];
          id?: string;
          item_count?: number;
          kind?: string;
          name?: string;
          unfinished_count?: number;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "trash_items_folder_id_fkey";
            columns: ["folder_id"];
            isOneToOne: false;
            referencedRelation: "folders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "trash_items_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "trash_items_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      trashed_responses: {
        Row: {
          created_at: string;
          form_id: string;
          relinks: Json;
          response_id: string;
          snapshot: Json;
          trash_item_id: string;
          upload_paths: string[];
        };
        ComputedFields: never;
        Insert: {
          created_at: string;
          form_id: string;
          relinks?: Json;
          response_id: string;
          snapshot: Json;
          trash_item_id: string;
          upload_paths?: string[];
        };
        Update: {
          created_at?: string;
          form_id?: string;
          relinks?: Json;
          response_id?: string;
          snapshot?: Json;
          trash_item_id?: string;
          upload_paths?: string[];
        };
        Relationships: [
          {
            foreignKeyName: "trashed_responses_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "trashed_responses_trash_item_id_fkey";
            columns: ["trash_item_id"];
            isOneToOne: false;
            referencedRelation: "trash_items";
            referencedColumns: ["id"];
          },
        ];
      };
      uploads: {
        Row: {
          created_at: string;
          id: string;
          mime_type: string;
          original_filename: string;
          question_id: string;
          response_id: string;
          size_bytes: number;
          status: Database["public"]["Enums"]["upload_status"];
          storage_path: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          mime_type: string;
          original_filename: string;
          question_id: string;
          response_id: string;
          size_bytes: number;
          status?: Database["public"]["Enums"]["upload_status"];
          storage_path: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          mime_type?: string;
          original_filename?: string;
          question_id?: string;
          response_id?: string;
          size_bytes?: number;
          status?: Database["public"]["Enums"]["upload_status"];
          storage_path?: string;
        };
        Relationships: [
          {
            foreignKeyName: "uploads_response_id_fkey";
            columns: ["response_id"];
            isOneToOne: false;
            referencedRelation: "responses";
            referencedColumns: ["id"];
          },
        ];
      };
      usage_counters: {
        Row: {
          metric: string;
          period_start: string;
          value: number;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          metric: string;
          period_start: string;
          value?: number;
          workspace_id: string;
        };
        Update: {
          metric?: string;
          period_start?: string;
          value?: number;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "usage_counters_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      variant_tests: {
        Row: {
          created_by: string | null;
          ended_at: string | null;
          form_id: string;
          id: string;
          name: string;
          split: number;
          started_at: string;
          status: string;
          variant_id: string;
          winner: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_by?: string | null;
          ended_at?: string | null;
          form_id: string;
          id?: string;
          name: string;
          split: number;
          started_at?: string;
          status?: string;
          variant_id: string;
          winner?: string | null;
        };
        Update: {
          created_by?: string | null;
          ended_at?: string | null;
          form_id?: string;
          id?: string;
          name?: string;
          split?: number;
          started_at?: string;
          status?: string;
          variant_id?: string;
          winner?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "variant_tests_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "variant_tests_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
        ];
      };
      visitor_profiles: {
        Row: {
          key: string;
          question_type: string;
          updated_at: string;
          value: Json;
          visitor_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          key: string;
          question_type: string;
          updated_at?: string;
          value: Json;
          visitor_id: string;
          workspace_id: string;
        };
        Update: {
          key?: string;
          question_type?: string;
          updated_at?: string;
          value?: Json;
          visitor_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "visitor_profiles_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      webhook_deliveries: {
        Row: {
          attempt_count: number;
          created_at: string;
          dedupe_key: string;
          duration_ms: number | null;
          endpoint_id: string;
          event_id: string;
          event_type: string;
          id: string;
          is_test: boolean;
          last_error: string | null;
          last_status_code: number | null;
          next_attempt_at: string;
          payload: Json;
          redelivery_of: string | null;
          response_id: string | null;
          status: Database["public"]["Enums"]["webhook_delivery_status"];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          attempt_count?: number;
          created_at?: string;
          dedupe_key?: string;
          duration_ms?: number | null;
          endpoint_id: string;
          event_id?: string;
          event_type: string;
          id?: string;
          is_test?: boolean;
          last_error?: string | null;
          last_status_code?: number | null;
          next_attempt_at?: string;
          payload: Json;
          redelivery_of?: string | null;
          response_id?: string | null;
          status?: Database["public"]["Enums"]["webhook_delivery_status"];
          updated_at?: string;
        };
        Update: {
          attempt_count?: number;
          created_at?: string;
          dedupe_key?: string;
          duration_ms?: number | null;
          endpoint_id?: string;
          event_id?: string;
          event_type?: string;
          id?: string;
          is_test?: boolean;
          last_error?: string | null;
          last_status_code?: number | null;
          next_attempt_at?: string;
          payload?: Json;
          redelivery_of?: string | null;
          response_id?: string | null;
          status?: Database["public"]["Enums"]["webhook_delivery_status"];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "webhook_deliveries_endpoint_id_fkey";
            columns: ["endpoint_id"];
            isOneToOne: false;
            referencedRelation: "webhook_endpoints";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "webhook_deliveries_redelivery_of_fkey";
            columns: ["redelivery_of"];
            isOneToOne: false;
            referencedRelation: "webhook_deliveries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "webhook_deliveries_response_id_fkey";
            columns: ["response_id"];
            isOneToOne: false;
            referencedRelation: "responses";
            referencedColumns: ["id"];
          },
        ];
      };
      webhook_endpoints: {
        Row: {
          api_key_id: string | null;
          config: Json;
          consecutive_failures: number;
          created_at: string;
          custom_headers: Json;
          enabled: boolean;
          form_id: string;
          id: string;
          kind: string;
          paused_at: string | null;
          secret_url: Json | null;
          signing_secret: string;
          updated_at: string;
          url: string;
        };
        ComputedFields: never;
        Insert: {
          api_key_id?: string | null;
          config?: Json;
          consecutive_failures?: number;
          created_at?: string;
          custom_headers?: Json;
          enabled?: boolean;
          form_id: string;
          id?: string;
          kind?: string;
          paused_at?: string | null;
          secret_url?: Json | null;
          signing_secret: string;
          updated_at?: string;
          url: string;
        };
        Update: {
          api_key_id?: string | null;
          config?: Json;
          consecutive_failures?: number;
          created_at?: string;
          custom_headers?: Json;
          enabled?: boolean;
          form_id?: string;
          id?: string;
          kind?: string;
          paused_at?: string | null;
          secret_url?: Json | null;
          signing_secret?: string;
          updated_at?: string;
          url?: string;
        };
        Relationships: [
          {
            foreignKeyName: "webhook_endpoints_api_key_fk";
            columns: ["api_key_id"];
            isOneToOne: false;
            referencedRelation: "api_keys";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "webhook_endpoints_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
        ];
      };
      workspace_handovers: {
        Row: {
          accepted_at: string | null;
          agency_id: string;
          claimed_by: string | null;
          created_at: string;
          created_by: string;
          expires_at: string;
          id: string;
          keep_agency_access: boolean;
          replaced_token_hashes: string[];
          status: string;
          to_email: string;
          token_hash: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          accepted_at?: string | null;
          agency_id: string;
          claimed_by?: string | null;
          created_at?: string;
          created_by: string;
          expires_at: string;
          id?: string;
          keep_agency_access?: boolean;
          replaced_token_hashes?: string[];
          status?: string;
          to_email: string;
          token_hash: string;
          workspace_id: string;
        };
        Update: {
          accepted_at?: string | null;
          agency_id?: string;
          claimed_by?: string | null;
          created_at?: string;
          created_by?: string;
          expires_at?: string;
          id?: string;
          keep_agency_access?: boolean;
          replaced_token_hashes?: string[];
          status?: string;
          to_email?: string;
          token_hash?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "workspace_handovers_agency_id_fkey";
            columns: ["agency_id"];
            isOneToOne: false;
            referencedRelation: "agencies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "workspace_handovers_claimed_by_fkey";
            columns: ["claimed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "workspace_handovers_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "workspace_handovers_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      workspace_invitations: {
        Row: {
          accepted_at: string | null;
          created_at: string;
          declined_at: string | null;
          email: string;
          expires_at: string;
          id: string;
          invited_by: string | null;
          replaced_token_hashes: string[];
          revoked_at: string | null;
          role: string;
          token_hash: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          accepted_at?: string | null;
          created_at?: string;
          declined_at?: string | null;
          email: string;
          expires_at?: string;
          id?: string;
          invited_by?: string | null;
          replaced_token_hashes?: string[];
          revoked_at?: string | null;
          role: string;
          token_hash: string;
          workspace_id: string;
        };
        Update: {
          accepted_at?: string | null;
          created_at?: string;
          declined_at?: string | null;
          email?: string;
          expires_at?: string;
          id?: string;
          invited_by?: string | null;
          replaced_token_hashes?: string[];
          revoked_at?: string | null;
          role?: string;
          token_hash?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "workspace_invitations_invited_by_fkey";
            columns: ["invited_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "workspace_invitations_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      workspace_members: {
        Row: {
          created_at: string;
          id: string;
          permissions: Json;
          role: Database["public"]["Enums"]["workspace_role"];
          user_id: string;
          via_agency_id: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          permissions?: Json;
          role?: Database["public"]["Enums"]["workspace_role"];
          user_id: string;
          via_agency_id?: string | null;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          permissions?: Json;
          role?: Database["public"]["Enums"]["workspace_role"];
          user_id?: string;
          via_agency_id?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "workspace_members_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "workspace_members_via_agency_id_fkey";
            columns: ["via_agency_id"];
            isOneToOne: false;
            referencedRelation: "agencies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "workspace_members_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      workspace_sso: {
        Row: {
          created_at: string;
          default_role: string;
          domain: string;
          enforced: boolean;
          provider_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          default_role?: string;
          domain: string;
          enforced?: boolean;
          provider_id: string;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          default_role?: string;
          domain?: string;
          enforced?: boolean;
          provider_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "workspace_sso_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: true;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      workspace_templates: {
        Row: {
          category: string;
          created_at: string;
          created_by: string;
          description: string | null;
          id: string;
          schema: Json;
          source_form_id: string | null;
          title: string;
          updated_at: string;
          visibility: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          category?: string;
          created_at?: string;
          created_by: string;
          description?: string | null;
          id?: string;
          schema: Json;
          source_form_id?: string | null;
          title: string;
          updated_at?: string;
          visibility?: string;
          workspace_id: string;
        };
        Update: {
          category?: string;
          created_at?: string;
          created_by?: string;
          description?: string | null;
          id?: string;
          schema?: Json;
          source_form_id?: string | null;
          title?: string;
          updated_at?: string;
          visibility?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "workspace_templates_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "workspace_templates_source_form_id_fkey";
            columns: ["source_form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "workspace_templates_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      workspaces: {
        Row: {
          agency_id: string | null;
          archived_at: string | null;
          created_at: string;
          custom_code: Json | null;
          email_branding: Json;
          enrichment_monthly_limit: number;
          entitlement_overrides: Json;
          id: string;
          invite_domains: string[];
          kind: string;
          name: string;
          owner_id: string;
          plan_id: string;
          require_mfa: boolean;
          response_retention_days: number | null;
          session_days: number;
          sessions_revoked_at: string | null;
          slug: string;
          status: string;
          status_changed_at: string | null;
          status_message: string | null;
          surveys_cleared_at: string | null;
          time_zone: string | null;
          trial_ends_at: string | null;
          trial_return_overrides: Json | null;
          trial_return_plan: string | null;
          updated_at: string;
          white_label: Json | null;
        };
        ComputedFields: never;
        Insert: {
          agency_id?: string | null;
          archived_at?: string | null;
          created_at?: string;
          custom_code?: Json | null;
          email_branding?: Json;
          enrichment_monthly_limit?: number;
          entitlement_overrides?: Json;
          id?: string;
          invite_domains?: string[];
          kind?: string;
          name: string;
          owner_id: string;
          plan_id?: string;
          require_mfa?: boolean;
          response_retention_days?: number | null;
          session_days?: number;
          sessions_revoked_at?: string | null;
          slug: string;
          status?: string;
          status_changed_at?: string | null;
          status_message?: string | null;
          surveys_cleared_at?: string | null;
          time_zone?: string | null;
          trial_ends_at?: string | null;
          trial_return_overrides?: Json | null;
          trial_return_plan?: string | null;
          updated_at?: string;
          white_label?: Json | null;
        };
        Update: {
          agency_id?: string | null;
          archived_at?: string | null;
          created_at?: string;
          custom_code?: Json | null;
          email_branding?: Json;
          enrichment_monthly_limit?: number;
          entitlement_overrides?: Json;
          id?: string;
          invite_domains?: string[];
          kind?: string;
          name?: string;
          owner_id?: string;
          plan_id?: string;
          require_mfa?: boolean;
          response_retention_days?: number | null;
          session_days?: number;
          sessions_revoked_at?: string | null;
          slug?: string;
          status?: string;
          status_changed_at?: string | null;
          status_message?: string | null;
          surveys_cleared_at?: string | null;
          time_zone?: string | null;
          trial_ends_at?: string | null;
          trial_return_overrides?: Json | null;
          trial_return_plan?: string | null;
          updated_at?: string;
          white_label?: Json | null;
        };
        Relationships: [
          {
            foreignKeyName: "workspaces_agency_id_fkey";
            columns: ["agency_id"];
            isOneToOne: false;
            referencedRelation: "agencies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "workspaces_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "workspaces_plan_id_fkey";
            columns: ["plan_id"];
            isOneToOne: false;
            referencedRelation: "plans";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "workspaces_trial_return_plan_fkey";
            columns: ["trial_return_plan"];
            isOneToOne: false;
            referencedRelation: "plans";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      admin_access_review: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_ack_alert: { Args: { p_id: number; p_note: string }; Returns: Json };
      admin_ai_overview: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_ai_pause: { Args: { p_reason: string }; Returns: Json };
      admin_apply: { Args: { p_note?: string; p_request_id: string }; Returns: Json };
      admin_apply_ai_change: { Args: { p_request_id: string }; Returns: Json };
      admin_apply_change: { Args: { p_request_id: string }; Returns: Json };
      admin_apply_message_send: { Args: { p_request_id: string }; Returns: Json };
      admin_apply_privacy_erasure: { Args: { p_request_id: string }; Returns: Json };
      admin_apply_staff_change: { Args: { p_request_id: string }; Returns: Json };
      admin_audit_feed: {
        Args: {
          p_before?: number;
          p_changes_only?: boolean;
          p_limit?: number;
          p_query?: string;
          p_since?: string;
          p_staff?: string;
          p_workspace?: string;
        };
        Returns: Json;
      };
      admin_audit_status: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_bootstrap_owner: {
        Args: { p_display_name: string; p_user_id: string };
        Returns: undefined;
      };
      admin_create_staff_invite: {
        Args: {
          p_display_name: string;
          p_email: string;
          p_reason: string;
          p_role: string;
          p_token_hash: string;
        };
        Returns: Json;
      };
      admin_custom_code_flags: { Args: { p_include_reviewed?: boolean }; Returns: Json };
      admin_customer_activity: {
        Args: { p_limit?: number; p_offset?: number; p_workspace_id: string };
        Returns: Json;
      };
      admin_customer_profile: { Args: { p_workspace_id: string }; Returns: Json };
      admin_customer_responses: {
        Args: { p_form_id?: string; p_workspace_id: string };
        Returns: Json;
      };
      admin_decide_change: {
        Args: { p_approve: boolean; p_id: string; p_note: string };
        Returns: Json;
      };
      admin_emergency_approve: {
        Args: { p_id: string; p_reason: string };
        Returns: Json;
      };
      admin_export_audit: {
        Args: {
          p_changes_only?: boolean;
          p_query?: string;
          p_since?: string;
          p_staff?: string;
          p_workspace?: string;
        };
        Returns: Json;
      };
      admin_export_customers: {
        Args: { p_plan?: string; p_query?: string; p_since?: string; p_view?: string };
        Returns: Json;
      };
      admin_find_account: { Args: { p_email: string }; Returns: Json };
      admin_form_custom_code: { Args: { p_form_id: string }; Returns: Json };
      admin_form_detail: { Args: { p_form_id: string }; Returns: Json };
      admin_form_inventory: {
        Args: { p_limit?: number; p_offset?: number; p_query?: string; p_state?: string };
        Returns: Json;
      };
      admin_form_preview: { Args: { p_form_id: string }; Returns: Json };
      admin_handle_site_submission: {
        Args: { p_handled: boolean; p_id: string };
        Returns: Json;
      };
      admin_home: { Args: { p_tz?: string }; Returns: Json };
      admin_integration_requests: { Args: { p_days?: number }; Returns: Json };
      admin_list_agencies: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_list_change_requests: {
        Args: { p_limit?: number; p_offset?: number; p_status?: string };
        Returns: Json;
      };
      admin_list_customers: {
        Args: {
          p_limit?: number;
          p_offset?: number;
          p_plan?: string;
          p_query?: string;
          p_since?: string;
          p_sort?: string;
          p_view?: string;
        };
        Returns: Json;
      };
      admin_list_drills: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_list_feature_flags: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_list_forms: {
        Args: {
          p_desc?: boolean;
          p_hide_test?: boolean;
          p_limit?: number;
          p_offset?: number;
          p_query?: string;
          p_sort?: string;
          p_state?: string;
        };
        Returns: Json;
      };
      admin_list_plans: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_list_staff: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_list_staff_invites: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_list_upgrade_requests: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_log_sentry_test: { Args: { p_event_id: string }; Returns: Json };
      admin_message_audience_count: { Args: { p_audience: Json }; Returns: Json };
      admin_message_cancel: { Args: { p_id: string }; Returns: Json };
      admin_message_draft: {
        Args: { p_audience: Json; p_body: string; p_kind: string; p_subject: string };
        Returns: Json;
      };
      admin_message_list: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_open_alerts: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_open_responses: {
        Args: { p_reason: string; p_workspace_id: string };
        Returns: Json;
      };
      admin_ops_health: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_ops_jobs: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_pause_form: {
        Args: {
          p_form_id: string;
          p_message?: string;
          p_pause: boolean;
          p_reason: string;
        };
        Returns: Json;
      };
      admin_portal_counts: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_privacy_close: {
        Args: { p_id: string; p_note: string; p_status: string };
        Returns: Json;
      };
      admin_privacy_export: { Args: { p_id: string }; Returns: Json };
      admin_privacy_find: { Args: { p_id: string }; Returns: Json };
      admin_privacy_get: { Args: { p_id: string }; Returns: Json };
      admin_privacy_open: {
        Args: { p_email: string; p_note: string; p_received_at: string; p_type: string };
        Returns: Json;
      };
      admin_privacy_overview: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_privacy_verify: { Args: { p_id: string; p_note: string }; Returns: Json };
      admin_read_audit: {
        Args: {
          p_action?: string;
          p_before?: number;
          p_limit?: number;
          p_outcome?: string;
          p_staff?: string;
        };
        Returns: Json;
      };
      admin_record_access_review: {
        Args: { p_notes: string; p_practice?: boolean; p_reviewed: string[] };
        Returns: Json;
      };
      admin_record_drill: {
        Args: {
          p_evidence_url: string;
          p_follow_ups: string;
          p_kind: string;
          p_outcome: string;
          p_scenario: string;
          p_succeeded: boolean;
        };
        Returns: Json;
      };
      admin_record_restore_test: {
        Args: {
          p_backup_time: string;
          p_checks: string;
          p_evidence_url: string;
          p_restored_to: string;
          p_succeeded: boolean;
        };
        Returns: Json;
      };
      admin_request_change: {
        Args: {
          p_action: string;
          p_payload: Json;
          p_reason: string;
          p_target_id: string;
          p_target_type: string;
        };
        Returns: Json;
      };
      admin_resource_usage: {
        Args: { p_limit?: number; p_sort?: string };
        Returns: Json;
      };
      admin_review_code_flag: {
        Args: { p_flag_id: string; p_note: string };
        Returns: Json;
      };
      admin_revoke_staff_invite: { Args: { p_id: string }; Returns: Json };
      admin_search_customers: {
        Args: { p_limit?: number; p_offset?: number; p_query: string };
        Returns: Json;
      };
      admin_set_feature_flag: {
        Args: {
          p_enabled: boolean;
          p_key: string;
          p_reason: string;
          p_workspace_id: string;
        };
        Returns: Json;
      };
      admin_set_form_custom_code: {
        Args: { p_form_id: string; p_off: boolean; p_reason: string };
        Returns: Json;
      };
      admin_site_submissions: {
        Args: { p_kind?: string; p_open_only?: boolean };
        Returns: Json;
      };
      admin_usage_overview: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_verify_audit_chain: {
        Args: Record<PropertyKey, never>;
        Returns: {
          entries: number;
          first_broken_id: number;
          head_hash: string;
        }[];
      };
      admin_whoami: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_withdraw_change: { Args: { p_id: string }; Returns: Json };
      admin_workspace_agency: { Args: { p_workspace_id: string }; Returns: Json };
      admin_workspace_requests: { Args: { p_workspace_id: string }; Returns: Json };
      admin_workspace_trial: { Args: { p_workspace_id: string }; Returns: Json };
      agency_accept_handover_free: {
        Args: { p_actor: string; p_handover_id: string };
        Returns: undefined;
      };
      agency_attach_workspace: {
        Args: { p_actor: string; p_agency_id: string; p_workspace_id: string };
        Returns: undefined;
      };
      agency_create_client: {
        Args: { p_actor: string; p_agency_id: string; p_name: string; p_slug: string };
        Returns: string;
      };
      agency_delete_client: {
        Args: {
          p_actor: string;
          p_agency_id: string;
          p_typed_name: string;
          p_workspace_id: string;
        };
        Returns: undefined;
      };
      agency_ending_noticed: {
        Args: { p_agency_id: string; p_ends_at: string };
        Returns: undefined;
      };
      agency_set_archived: {
        Args: {
          p_actor: string;
          p_agency_id: string;
          p_archived: boolean;
          p_workspace_id: string;
        };
        Returns: undefined;
      };
      agency_slots: {
        Args: { p_agency_id: string };
        Returns: {
          allowed: number;
          extra: number;
          used: number;
        }[];
      };
      agency_usage: {
        Args: { p_agency_id: string };
        Returns: {
          address_lookups: number;
          ai_credits: number;
          archived_at: string;
          custom_domain: string;
          emails: number;
          forms: number;
          handover_pending: boolean;
          kind: string;
          last_activity: string;
          name: string;
          responses: number;
          storage_bytes: number;
          workspace_id: string;
        }[];
      };
      ai_begin: {
        Args: {
          p_cost?: number;
          p_credit_limit: number;
          p_feature: string;
          p_workspace_id: string;
        };
        Returns: Json;
      };
      ai_record_usage: {
        Args: {
          p_attempts: Json;
          p_error_kind?: string;
          p_feature: string;
          p_latency_ms: number;
          p_outcome: string;
          p_request_id?: string;
          p_requested_model: string;
          p_served_model: string;
          p_workspace_id: string;
        };
        Returns: number;
      };
      ai_refund: {
        Args: { p_credits: number; p_workspace_id: string };
        Returns: undefined;
      };
      analytics_rolled_count: {
        Args: { p_event_type: string; p_form_id: string; p_since: string };
        Returns: number;
      };
      api_take: {
        Args: {
          p_burst: number;
          p_per_day: number;
          p_per_minute: number;
          p_workspace_id: string;
        };
        Returns: Json;
      };
      api_usage_summary: { Args: { p_workspace_id: string }; Returns: Json };
      approval_begin_step: {
        Args: {
          p_position: number;
          p_response: string;
          p_round: number;
          p_rows: Json;
          p_skip_note: string;
          p_step_id: string;
        };
        Returns: boolean;
      };
      approval_cancel_many: {
        Args: { p_actor: string; p_ids: string[]; p_reason: string };
        Returns: number;
      };
      approval_close_step: {
        Args: { p_position: number; p_response: string; p_round: number };
        Returns: boolean;
      };
      approval_decide: {
        Args: {
          p_actor: string;
          p_comment: string;
          p_decision: string;
          p_shared: boolean;
          p_status: string;
        };
        Returns: Json;
      };
      approval_finish: {
        Args: { p_response: string; p_round: number; p_status: string };
        Returns: boolean;
      };
      approval_reassign: {
        Args: {
          p_note: string;
          p_position: number;
          p_remove: string;
          p_response: string;
          p_round: number;
          p_row: Json;
        };
        Returns: boolean;
      };
      approval_restart: {
        Args: { p_from_position: number; p_new_round: boolean; p_response: string };
        Returns: number;
      };
      approval_start: {
        Args: { p_flow_version: number; p_response: string; p_status_token_hash: string };
        Returns: boolean;
      };
      archive_form: {
        Args: { p_form_id: string; p_keep_bookings?: boolean };
        Returns: Json;
      };
      automation_claim: {
        Args: { p_ids?: string[]; p_limit?: number };
        Returns: {
          attempt_group: number;
          automation_id: string;
          automation_version: number;
          call_apps: boolean;
          created_at: string;
          current_step: string | null;
          depth: number;
          ended_at: string | null;
          error: string | null;
          event_id: string;
          id: string;
          is_test: boolean;
          locked_until: string | null;
          response_id: string | null;
          resume_at: string | null;
          status: string;
          steps: Json;
          tester_id: string | null;
          trigger_kind: string;
          waiting_on: Json | null;
          workspace_id: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "automation_runs";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      billing_apply_subscription: {
        Args: {
          p_cancel_at_period_end: boolean;
          p_currency: string;
          p_current_period_end: string;
          p_customer_id: string;
          p_extra_slots?: number;
          p_interval: string;
          p_plan_id: string;
          p_provider: string;
          p_status: string;
          p_subscription_id: string;
          p_workspace_id: string;
        };
        Returns: Json;
      };
      billing_claim_event: {
        Args: { p_event_id: string; p_provider: string; p_type: string };
        Returns: boolean;
      };
      billing_plan_for_provider_plan: {
        Args: { p_provider: string; p_provider_plan_id: string };
        Returns: {
          billing_interval: string;
          extra_slots: number;
          plan_id: string;
        }[];
      };
      billing_provider_plan: {
        Args: {
          p_amount: number;
          p_currency: string;
          p_interval: string;
          p_plan_id: string;
          p_provider: string;
        };
        Returns: string;
      };
      billing_remember_provider_plan: {
        Args: {
          p_amount: number;
          p_currency: string;
          p_interval: string;
          p_plan_id: string;
          p_provider: string;
          p_provider_plan_id: string;
        };
        Returns: undefined;
      };
      billing_remember_provider_plan_slots: {
        Args: {
          p_amount: number;
          p_currency: string;
          p_extra_slots: number;
          p_interval: string;
          p_plan_id: string;
          p_provider: string;
          p_provider_plan_id: string;
        };
        Returns: undefined;
      };
      book_slot: {
        Args: {
          p_attendee_email: string;
          p_attendee_name: string;
          p_attendee_time_zone: string;
          p_booking_type_id: string;
          p_duration_minutes?: number;
          p_form_id: string;
          p_host_ids: string[];
          p_manage_token_hash: string;
          p_rescheduled_from?: string;
          p_response_id: string;
          p_starts_at: string;
        };
        Returns: {
          ends_at: string;
          host_id: string;
          id: string;
          starts_at: string;
        }[];
      };
      brand_forms_using: {
        Args: { p_home: string; p_url: string };
        Returns: {
          draft: Json;
          form_id: string;
          published: Json;
          title: string;
          workspace_id: string;
          workspace_name: string;
        }[];
      };
      brand_item_for: { Args: { p_kind: string; p_ref: string }; Returns: string };
      brand_items_in: {
        Args: { p_workspace: string };
        Returns: {
          agency_id: string;
          agency_name: string;
          id: string;
          kind: string;
          own: boolean;
          ref_id: string;
          share_scope: string;
        }[];
      };
      brand_kit_usage: {
        Args: { p_home: string };
        Returns: {
          form_count: number;
          item_id: string;
          workspace_names: string[];
        }[];
      };
      brand_replace_url: {
        Args: { p_home: string; p_new: string; p_old: string };
        Returns: number;
      };
      call_cron_endpoint: { Args: { p_path: string }; Returns: undefined };
      can_admin_workspace: { Args: { target_workspace_id: string }; Returns: boolean };
      can_edit_workspace: { Args: { target_workspace_id: string }; Returns: boolean };
      can_see_brand_item: { Args: { p_item: string }; Returns: boolean };
      chat_claim_turn: {
        Args: { p_session_id: string; p_token_hash: string };
        Returns: Json;
      };
      chat_forget_idle: { Args: { p_idle?: string }; Returns: number };
      chat_form_credits_this_month: { Args: { p_form_id: string }; Returns: number };
      chat_form_encrypted: { Args: { p_form_id: string }; Returns: boolean };
      chat_save_turn: {
        Args: {
          p_classic_reason?: string;
          p_credits: number;
          p_messages: Json;
          p_replies: number;
          p_session_id: string;
          p_state: Json;
          p_status: string;
          p_turn_id?: string;
        };
        Returns: number;
      };
      choice_list_usage: {
        Args: { p_workspace_id: string };
        Returns: {
          forms: number;
          list_id: string;
        }[];
      };
      claim_connector_jobs: {
        Args: { p_lease_seconds: number; p_limit: number };
        Returns: {
          action: string;
          attempt_count: number;
          booking_id: string | null;
          connection_id: string | null;
          created_at: string;
          duration_ms: number | null;
          event: string;
          held_reason: string | null;
          id: string;
          idempotency_key: string;
          last_attempt_at: string | null;
          last_code: number | null;
          last_error: string | null;
          link_id: string | null;
          next_attempt_at: string;
          payload: Json;
          provider: string;
          request_summary: Json | null;
          response_id: string | null;
          result: Json | null;
          status: string;
          updated_at: string;
          workspace_id: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "connector_jobs";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      claim_documents: {
        Args: { p_document_id?: string; p_limit?: number; p_response_id?: string };
        Returns: {
          attempts: number;
          automation_run_id: string | null;
          counted: boolean;
          created_at: string;
          document_template_id: string | null;
          drive_file_id: string | null;
          error: string | null;
          file_name: string;
          form_id: string;
          format: string;
          id: string;
          is_test: boolean;
          locked_until: string | null;
          made_by: string;
          next_attempt_at: string;
          pdf_template_id: string | null;
          ready_at: string | null;
          respondent_emailed_at: string | null;
          response_id: string | null;
          sha256: string | null;
          size_bytes: number | null;
          status: string;
          storage_path: string | null;
          template_name: string;
          template_version: number;
          workspace_id: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "generated_documents";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      claim_due_sheets_syncs: {
        Args: { p_lease_seconds: number; p_limit: number };
        Returns: {
          action: string;
          attempt_count: number;
          connection_id: string;
          created_at: string;
          id: string;
          last_error: string | null;
          next_attempt_at: string;
          response_id: string | null;
          sheet_range: string | null;
          status: Database["public"]["Enums"]["sheets_sync_status"];
          updated_at: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "sheets_sync_log";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      claim_due_webhook_deliveries: {
        Args: { p_lease_seconds: number; p_limit: number };
        Returns: {
          attempt_count: number;
          created_at: string;
          dedupe_key: string;
          duration_ms: number | null;
          endpoint_id: string;
          event_id: string;
          event_type: string;
          id: string;
          is_test: boolean;
          last_error: string | null;
          last_status_code: number | null;
          next_attempt_at: string;
          payload: Json;
          redelivery_of: string | null;
          response_id: string | null;
          status: Database["public"]["Enums"]["webhook_delivery_status"];
          updated_at: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "webhook_deliveries";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      claim_owner_emails: {
        Args: { p_limit: number; p_response_id?: string };
        Returns: {
          attempts: number;
          created_at: string;
          form_id: string;
          id: string;
          idempotency_key: string;
          kind: string;
          last_error: string | null;
          next_attempt_at: string;
          provider_message_id: string | null;
          recipient: string;
          response_id: string | null;
          sent_at: string | null;
          status: string;
          updated_at: string;
          workspace_id: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "owner_email_log";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      claim_response_sheets_syncs: {
        Args: { p_lease_seconds: number; p_limit: number; p_response_id: string };
        Returns: {
          action: string;
          attempt_count: number;
          connection_id: string;
          created_at: string;
          id: string;
          last_error: string | null;
          next_attempt_at: string;
          response_id: string | null;
          sheet_range: string | null;
          status: Database["public"]["Enums"]["sheets_sync_status"];
          updated_at: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "sheets_sync_log";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      claim_response_webhook_deliveries: {
        Args: { p_lease_seconds: number; p_limit: number; p_response_id: string };
        Returns: {
          attempt_count: number;
          created_at: string;
          dedupe_key: string;
          duration_ms: number | null;
          endpoint_id: string;
          event_id: string;
          event_type: string;
          id: string;
          is_test: boolean;
          last_error: string | null;
          last_status_code: number | null;
          next_attempt_at: string;
          payload: Json;
          redelivery_of: string | null;
          response_id: string | null;
          status: Database["public"]["Enums"]["webhook_delivery_status"];
          updated_at: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "webhook_deliveries";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      claim_scoped_connector_jobs: {
        Args: {
          p_booking_id: string;
          p_lease_seconds: number;
          p_limit: number;
          p_response_id: string;
        };
        Returns: {
          action: string;
          attempt_count: number;
          booking_id: string | null;
          connection_id: string | null;
          created_at: string;
          duration_ms: number | null;
          event: string;
          held_reason: string | null;
          id: string;
          idempotency_key: string;
          last_attempt_at: string | null;
          last_code: number | null;
          last_error: string | null;
          link_id: string | null;
          next_attempt_at: string;
          payload: Json;
          provider: string;
          request_summary: Json | null;
          response_id: string | null;
          result: Json | null;
          status: string;
          updated_at: string;
          workspace_id: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "connector_jobs";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      coedit_channel_ok: { Args: { p_topic: string }; Returns: boolean };
      coedit_commit: {
        Args: {
          p_base: number;
          p_deleted: string[];
          p_draft: string;
          p_expected_rev: number;
          p_form: string;
          p_ops: Json;
          p_schema: Json;
          p_session: string;
          p_targets: string[];
          p_user: string;
        };
        Returns: Json;
      };
      coedit_lock: {
        Args: {
          p_action: string;
          p_form: string;
          p_session: string;
          p_target: string;
          p_user: string;
        };
        Returns: Json;
      };
      coedit_prune: { Args: Record<PropertyKey, never>; Returns: Json };
      coedit_restore: {
        Args: {
          p_draft: string;
          p_form: string;
          p_session: string;
          p_snapshot: string;
          p_user: string;
        };
        Returns: Json;
      };
      coedit_seat: {
        Args: {
          p_form: string;
          p_limit: number;
          p_release?: boolean;
          p_session: string;
          p_user: string;
        };
        Returns: Json;
      };
      complete_response_atomic: {
        Args: {
          p_answers: Json;
          p_certificate?: Json;
          p_ending_id: string;
          p_idempotency_key: string;
          p_last_question_id: string;
          p_outcome?: Json;
          p_repeat_count_partial?: boolean;
          p_repeat_fingerprint?: string;
          p_repeat_kind?: string;
          p_repeat_masked?: string;
          p_repeat_method?: string;
          p_repeat_since?: string;
          p_response_id: string;
          p_revision: number;
          p_spam?: boolean;
        };
        Returns: {
          ending_id: string;
          form_id: string;
          outcome: string;
        }[];
      };
      confirm_option_places: { Args: { p_response: string }; Returns: number };
      connector_link_outcome: {
        Args: { p_failed: boolean; p_link_id: string };
        Returns: boolean;
      };
      connector_link_stats: {
        Args: { p_link_id: string; p_since: string };
        Returns: Json;
      };
      connector_status: {
        Args: { p_workspace_id: string };
        Returns: {
          created_at: string;
          id: string;
          label: string;
          provider: string;
          settings: Json;
          status: string;
          user_id: string;
        }[];
      };
      contacts_import: {
        Args: { p_list_id: string; p_max: number; p_rows: Json; p_workspace_id: string };
        Returns: Json;
      };
      contacts_list_keep: {
        Args: { p_emails: string[]; p_list_id: string };
        Returns: number;
      };
      correct_submitted_answer: {
        Args: {
          p_actor: string;
          p_question_id: string;
          p_reason: string;
          p_request_id?: string;
          p_response_id: string;
          p_value: Json;
        };
        Returns: number;
      };
      count_prefill_lookup: {
        Args: { p_form_id: string; p_outcome: string };
        Returns: undefined;
      };
      country_block_summary: {
        Args: { p_form_id: string };
        Returns: {
          blocked: number;
          country: string;
        }[];
      };
      country_rule_for: {
        Args: { p_form_id?: string; p_response_id?: string };
        Returns: Json;
      };
      create_form_with_draft: {
        Args: {
          p_created_by?: string;
          p_schema: Json;
          p_slug: string;
          p_title: string;
          p_workspace_id: string;
        };
        Returns: string;
      };
      create_workspace_with_owner: {
        Args: { workspace_name: string; workspace_slug: string };
        Returns: {
          agency_id: string | null;
          archived_at: string | null;
          created_at: string;
          custom_code: Json | null;
          email_branding: Json;
          enrichment_monthly_limit: number;
          entitlement_overrides: Json;
          id: string;
          invite_domains: string[];
          kind: string;
          name: string;
          owner_id: string;
          plan_id: string;
          require_mfa: boolean;
          response_retention_days: number | null;
          session_days: number;
          sessions_revoked_at: string | null;
          slug: string;
          status: string;
          status_changed_at: string | null;
          status_message: string | null;
          surveys_cleared_at: string | null;
          time_zone: string | null;
          trial_ends_at: string | null;
          trial_return_overrides: Json | null;
          trial_return_plan: string | null;
          updated_at: string;
          white_label: Json | null;
        };
        SetofOptions: {
          from: "*";
          to: "workspaces";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      email_domain_event: {
        Args: { p_domain: string; p_kind: string };
        Returns: {
          domain_id: string;
          paused: boolean;
        }[];
      };
      email_verification_attempt: {
        Args: { p_question_id: string; p_response_id: string };
        Returns: {
          attempts: number;
          code_hash: string;
          email: string;
          expires_at: string;
          verified_at: string;
        }[];
      };
      encryption_add_grants: {
        Args: { p_actor: string; p_form_id: string; p_grants: Json };
        Returns: number;
      };
      encryption_keyring: {
        Args: { p_form_id?: string; p_member_id: string; p_workspace_id: string };
        Returns: Json;
      };
      encryption_new_form_key: {
        Args: {
          p_actor: string;
          p_form_id: string;
          p_grants: Json;
          p_key: Json;
          p_settings?: Json;
        };
        Returns: Json;
      };
      encryption_remove_access: {
        Args: { p_form_id: string; p_member_id: string };
        Returns: number;
      };
      encryption_save_member_key: {
        Args: {
          p_key: Json;
          p_member_id: string;
          p_mode: string;
          p_workspace_id: string;
        };
        Returns: Json;
      };
      end_workspace_sessions: { Args: { p_workspace_id: string }; Returns: number };
      enrichment_cache_hit: { Args: { p_workspace_id: string }; Returns: undefined };
      enrichment_claim: {
        Args: { p_lease_seconds: number; p_limit: number; p_response_id: string };
        Returns: {
          attempts: number;
          company_industry: string | null;
          company_size: string | null;
          created_at: string;
          data: Json | null;
          domain: string | null;
          finished_at: string | null;
          form_id: string;
          next_attempt_at: string;
          reason: string | null;
          refresh: boolean;
          response_id: string;
          source: string | null;
          status: string;
          workspace_id: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "response_enrichments";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      enrichment_month: { Args: Record<PropertyKey, never>; Returns: string };
      enrichment_reserve: {
        Args: { p_kind: string; p_limit: number; p_workspace_id: string };
        Returns: number;
      };
      enrichment_take_domain: {
        Args: { p_domain: string; p_seconds: number; p_workspace_id: string };
        Returns: boolean;
      };
      enrichment_unreserve: { Args: { p_workspace_id: string }; Returns: undefined };
      experiment_stats: {
        Args: { target_experiment_id: string };
        Returns: {
          completed: number;
          form_id: string;
          started: number;
        }[];
      };
      expire_option_holds: { Args: Record<PropertyKey, never>; Returns: number };
      feature_enabled: {
        Args: { p_key: string; p_workspace_id: string };
        Returns: boolean;
      };
      form_custom_code_hosts: {
        Args: { p_domain_id: string; p_slug: string };
        Returns: string[];
      };
      form_embed_origins: { Args: { p_slug: string }; Returns: string[] };
      form_is_archived: { Args: { p_slug: string }; Returns: boolean };
      form_public_gate: { Args: { p_slug: string }; Returns: Json };
      form_workspace_status: { Args: { p_form_id: string }; Returns: string };
      has_permission: {
        Args: { permission: string; target_workspace_id: string };
        Returns: boolean;
      };
      hit_rate_limit: {
        Args: { p_key: string; p_limit: number; p_window_seconds: number };
        Returns: boolean;
      };
      import_claim: {
        Args: { p_id: string; p_limit: number; p_sync: boolean };
        Returns: string[];
      };
      import_create_form: {
        Args: {
          p_compiled: Json;
          p_counts: Json;
          p_cursor: Json;
          p_draft: Json;
          p_import_id: string;
          p_items: Json;
          p_next_phase: string;
          p_report: Json;
          p_slug: string;
          p_title: string;
        };
        Returns: {
          form_id: string;
          form_version_id: string;
        }[];
      };
      import_wipe_expired_tokens: { Args: Record<PropertyKey, never>; Returns: number };
      import_write_responses: {
        Args: { p_import_id: string; p_past: boolean; p_rows: Json };
        Returns: {
          response_id: string;
          source_response_id: string;
        }[];
      };
      increment_usage: {
        Args: { p_amount?: number; p_metric: string; p_workspace_id: string };
        Returns: number;
      };
      int_arrays_add: { Args: { a: number[]; b: number[] }; Returns: number[] };
      integration_status: {
        Args: { p_workspace_id: string };
        Returns: {
          created_at: string;
          label: string;
          provider: string;
          status: string;
        }[];
      };
      is_form_member: { Args: { p_form_id: string }; Returns: boolean };
      is_workspace_member: { Args: { target_workspace_id: string }; Returns: boolean };
      issue_response_document: {
        Args: { p_document_id: string; p_response_id: string };
        Returns: {
          emailed_at: string;
          id: string;
          issued_at: string;
          number: number;
        }[];
      };
      jwt_has_sso: { Args: { claims: Json }; Returns: boolean };
      list_leads: {
        Args: {
          p_form_id?: string;
          p_limit?: number;
          p_offset?: number;
          p_search?: string;
          p_workspace_id: string;
        };
        Returns: {
          captured_at: string;
          form_id: string;
          form_title: string;
          last_active_at: string;
          referrer: string;
          response_id: string;
          status: Database["public"]["Enums"]["response_status"];
          total_count: number;
          utm_source: string;
          value: Json;
        }[];
      };
      log_country_block: {
        Args: {
          p_country: string;
          p_device: string;
          p_form_id: string;
          p_kind: string;
          p_visitor_hash: string;
        };
        Returns: undefined;
      };
      mfa_satisfied: { Args: Record<PropertyKey, never>; Returns: boolean };
      mfa_session_recovered: { Args: Record<PropertyKey, never>; Returns: boolean };
      move_form: {
        Args: {
          p_actor: string;
          p_app_url: string;
          p_archive_slug: string;
          p_archive_title: string;
          p_form: string;
          p_leave_responses: boolean;
          p_target: string;
        };
        Returns: Json;
      };
      ops_agencies_ending: {
        Args: Record<PropertyKey, never>;
        Returns: {
          agency_id: string;
          agency_name: string;
          clients: string[];
          ends_at: string;
          owner_email: string;
        }[];
      };
      ops_alert_recipients: {
        Args: Record<PropertyKey, never>;
        Returns: {
          email: string;
        }[];
      };
      ops_alerts_to_notify: {
        Args: Record<PropertyKey, never>;
        Returns: {
          first_seen_at: string;
          id: number;
          kind: string;
          message: string;
          severity: string;
        }[];
      };
      ops_claim_deferred_notifications: {
        Args: Record<PropertyKey, never>;
        Returns: {
          day: string;
          form_id: string;
          responses: number;
          workspace_id: string;
        }[];
      };
      ops_defer_notification: {
        Args: { p_form_id: string; p_workspace_id: string };
        Returns: undefined;
      };
      ops_email_delivery: { Args: Record<PropertyKey, never>; Returns: Json };
      ops_end_address_grandfathering: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      ops_end_trials: { Args: Record<PropertyKey, never>; Returns: number };
      ops_expire_change_requests: { Args: Record<PropertyKey, never>; Returns: number };
      ops_expire_handovers: { Args: Record<PropertyKey, never>; Returns: number };
      ops_mark_notified: { Args: { p_ids: number[] }; Returns: undefined };
      ops_message_claim: {
        Args: { p_limit?: number };
        Returns: {
          body: string;
          email: string;
          id: number;
          kind: string;
          subject: string;
        }[];
      };
      ops_message_result: {
        Args: { p_error?: string; p_id: number; p_ok: boolean; p_provider_id?: string };
        Returns: undefined;
      };
      ops_phase4_checks: { Args: Record<PropertyKey, never>; Returns: undefined };
      ops_phase5_checks: { Args: Record<PropertyKey, never>; Returns: undefined };
      ops_prune_api_usage: { Args: Record<PropertyKey, never>; Returns: number };
      ops_record_retention_run: {
        Args: {
          p_counts: Json;
          p_duration_ms?: number;
          p_error?: string;
          p_job: string;
          p_ok: boolean;
        };
        Returns: undefined;
      };
      ops_replace_font_families: { Args: { p_fonts: Json }; Returns: number };
      ops_run_checks: { Args: Record<PropertyKey, never>; Returns: number };
      ops_set_alert: {
        Args: {
          p_active: boolean;
          p_details: Json;
          p_kind: string;
          p_message: string;
          p_severity: string;
        };
        Returns: undefined;
      };
      ops_storage_deletions_claim: {
        Args: { p_limit?: number };
        Returns: {
          bucket: string;
          id: number;
          path: string;
        }[];
      };
      ops_storage_deletions_done: {
        Args: { p_error?: string; p_ids: number[] };
        Returns: undefined;
      };
      outgoing_email_claim: {
        Args: { p_limit: number; p_workspace_id?: string };
        Returns: {
          always_deliver: boolean;
          attempts: number;
          created_at: string;
          id: string;
          idempotency_key: string | null;
          label: string;
          last_reply: string | null;
          locked_until: string | null;
          next_attempt_at: string;
          payload: Json | null;
          queued_at: string;
          sent_at: string | null;
          status: string;
          via: string;
          workspace_id: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "outgoing_emails";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      pay_option_places: { Args: { p_response: string }; Returns: string };
      payment_attempts_to_reconcile: {
        Args: { p_limit: number };
        Returns: {
          id: string;
          provider: string;
          provider_ref: string;
          response_id: string;
        }[];
      };
      pending_plan_request: { Args: { p_workspace_id: string }; Returns: Json };
      poll_counts: {
        Args: { p_form_id: string; p_question_ids: string[] };
        Returns: {
          choice: string;
          question_id: string;
          votes: number;
        }[];
      };
      pooled_storage_bytes: { Args: { p_workspace_id: string }; Returns: number };
      pooled_usage: {
        Args: { p_metric: string; p_workspace_id: string };
        Returns: number;
      };
      portal_backfill: { Args: { p_form_id: string; p_limit?: number }; Returns: number };
      portal_check_code: {
        Args: {
          p_code: string;
          p_email: string;
          p_ip?: unknown;
          p_session_days: number;
          p_token_hash: string;
          p_user_agent?: string;
          p_workspace_id: string;
        };
        Returns: {
          result: string;
          session_id: string;
          tries_left: number;
        }[];
      };
      prune_audit_logs: { Args: Record<PropertyKey, never>; Returns: number };
      prune_operational_data: { Args: { p_batch?: number }; Returns: Json };
      prune_step_stats: { Args: Record<PropertyKey, never>; Returns: number };
      public_plans: {
        Args: Record<PropertyKey, never>;
        Returns: {
          annual_inr: number;
          annual_usd: number;
          entitlements: Json;
          id: string;
          monthly_inr: number;
          monthly_usd: number;
          name: string;
          sort_order: number;
          tagline: string;
        }[];
      };
      public_template: {
        Args: { p_id: string };
        Returns: {
          category: string;
          description: string;
          id: string;
          schema: Json;
          slug: string;
          title: string;
        }[];
      };
      public_template_by_slug: {
        Args: { p_slug: string };
        Returns: {
          category: string;
          description: string;
          estimated_minutes: number;
          id: string;
          kind: string;
          question_count: number;
          requires: string[];
          schema: Json;
          seo: Json;
          slug: string;
          subcategory: string;
          tags: string[];
          title: string;
        }[];
      };
      public_templates: {
        Args: Record<PropertyKey, never>;
        Returns: {
          category: string;
          description: string;
          estimated_minutes: number;
          featured: boolean;
          id: string;
          kind: string;
          preview: Json;
          question_count: number;
          requires: string[];
          slug: string;
          subcategory: string;
          tags: string[];
          title: string;
        }[];
      };
      publish_form_version: {
        Args: { compiled_schema: Json; target_form_id: string };
        Returns: {
          created_at: string;
          form_id: string;
          id: string;
          published_at: string | null;
          published_by: string | null;
          revision: number;
          schema: Json;
          status: Database["public"]["Enums"]["form_version_status"];
          updated_at: string;
          version_number: number;
        };
        SetofOptions: {
          from: "*";
          to: "form_versions";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      publish_question_block_version: {
        Args: { p_block_id: string; p_questions: Json };
        Returns: number;
      };
      purge_old_connector_deliveries: { Args: { p_limit?: number }; Returns: number };
      quiz_claim: { Args: { p_response_id: string; p_tab: string }; Returns: Json };
      quiz_due_attempts: {
        Args: { p_limit?: number };
        Returns: {
          response_id: string;
        }[];
      };
      quiz_enter: {
        Args: {
          p_question_id: string;
          p_response_id: string;
          p_tab: string;
          p_timed_out?: string;
        };
        Returns: Json;
      };
      quiz_finish: {
        Args: { p_by: string; p_ran_out: string[]; p_response_id: string };
        Returns: undefined;
      };
      quiz_start: {
        Args: {
          p_factor: number;
          p_limits: Json;
          p_link_hash: string;
          p_response_id: string;
          p_source: string;
          p_tab: string;
        };
        Returns: Json;
      };
      quiz_submit_view: {
        Args: { p_auto: boolean; p_response_id: string };
        Returns: Json;
      };
      recalculate_outcomes: {
        Args: { p_form_id: string; p_rows: Json };
        Returns: number;
      };
      reconcile_option_limits: { Args: Record<PropertyKey, never>; Returns: number };
      record_payment_paid: {
        Args: { p_provider_payment_id: string; p_provider_ref: string };
        Returns: string;
      };
      record_step_events: {
        Args: {
          p_classic: boolean;
          p_device: string;
          p_events: Json;
          p_form_id: string;
          p_session_id: string;
          p_started_at: string;
          p_version_id: string;
        };
        Returns: boolean;
      };
      record_webhook_attempt: {
        Args: { p_endpoint_id: string; p_ok: boolean };
        Returns: boolean;
      };
      recovery_claim: {
        Args: { p_limit: number };
        Returns: {
          attempts: number;
          clicked_at: string | null;
          contact_id: string;
          created_at: string;
          form_id: string;
          id: string;
          link_expires_at: string | null;
          locked_until: string | null;
          next_attempt_at: string;
          provider_message_id: string | null;
          scheduled_for: string;
          sent_at: string | null;
          seq: number;
          skip_reason: string | null;
          status: string;
          via: string | null;
          workspace_id: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "recovery_emails";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      recovery_schedule: { Args: { p_now?: string }; Returns: number };
      recovery_stop_reason: { Args: { p_email_id: string }; Returns: string };
      redeem_recovery_code: {
        Args: { p_code_hash: string; p_session_id: string; p_user_id: string };
        Returns: number;
      };
      release_option_places: {
        Args: { p_forget: boolean; p_response: string };
        Returns: number;
      };
      repeat_exists: {
        Args: {
          p_count_partial: boolean;
          p_except?: string;
          p_fingerprint: string;
          p_form_id: string;
          p_kind: string;
          p_since: string;
        };
        Returns: boolean;
      };
      replace_choice_list_items: {
        Args: { p_items: Json; p_list_id: string };
        Returns: number;
      };
      report_source: {
        Args: {
          p_filters?: Json;
          p_limit?: number;
          p_offset?: number;
          p_owner?: boolean;
          p_report_id: string;
        };
        Returns: Json;
      };
      request_plan_upgrade: {
        Args: { p_note: string; p_plan_id: string; p_workspace_id: string };
        Returns: Json;
      };
      resolve_app_host: {
        Args: { p_host: string };
        Returns: {
          agency_id: string;
          white_label_on: boolean;
        }[];
      };
      resolve_custom_domain: {
        Args: { p_hostname: string };
        Returns: {
          default_slug: string;
          domain_id: string;
        }[];
      };
      response_dropoff: {
        Args: { idle_minutes: number; target_form_id: string };
        Returns: {
          question_id: string;
          stopped: number;
        }[];
      };
      response_is_confidential: { Args: { p_form_id: string }; Returns: boolean };
      response_number: { Args: { p_response_id: string }; Returns: number };
      response_question_reach: {
        Args: { since?: string; target_form_id: string };
        Returns: {
          question_id: string;
          reached: number;
        }[];
      };
      response_reach: {
        Args: { since?: string; target_form_id: string };
        Returns: {
          last_question_id: string;
          responses: number;
          status: string;
        }[];
      };
      response_source_conversion: {
        Args: { since?: string; target_form_id: string };
        Returns: {
          completed: number;
          source: string;
          started: number;
        }[];
      };
      responses_by_email: {
        Args: { p_email: string; p_workspace_id: string };
        Returns: {
          completed_at: string;
          form_id: string;
          form_title: string;
          response_id: string;
          started_at: string;
          status: Database["public"]["Enums"]["response_status"];
        }[];
      };
      responses_due_abandoned_event: {
        Args: { p_limit: number };
        Returns: {
          endpoint_id: string;
          last_active_at: string;
          response_id: string;
        }[];
      };
      responses_missing_connector_sync: {
        Args: { p_limit: number };
        Returns: {
          response_id: string;
        }[];
      };
      responses_missing_sheets_sync: {
        Args: { p_limit: number };
        Returns: {
          connection_id: string;
          response_id: string;
        }[];
      };
      responses_missing_webhook_delivery: {
        Args: { p_limit: number };
        Returns: {
          endpoint_id: string;
          response_id: string;
        }[];
      };
      restore_form: { Args: { p_form_id: string }; Returns: Json };
      restore_trashed_responses: { Args: { p_item: string }; Returns: number };
      reward_add_codes: {
        Args: { p_codes: string[]; p_prize_id: string };
        Returns: Json;
      };
      reward_play: {
        Args: {
          p_browser_hash: string;
          p_drawn: number;
          p_email_hash: string;
          p_response_id: string;
        };
        Returns: Json;
      };
      reward_prize_stats: {
        Args: { p_game_id: string };
        Returns: {
          codes_left: number;
          codes_total: number;
          prize_id: string;
        }[];
      };
      reward_save_prizes: {
        Args: { p_game_id: string; p_prizes: Json };
        Returns: string[];
      };
      roll_up_step_stats: {
        Args: { p_form_id?: string; p_from?: string };
        Returns: number;
      };
      rollup_analytics_events: {
        Args: { p_batch?: number; p_keep_days?: number };
        Returns: number;
      };
      save_response_progress: {
        Args: {
          p_answers: Json;
          p_has_answer: boolean;
          p_last_question_id: string;
          p_response_id: string;
          p_revision: number;
        };
        Returns: {
          client_revision: number;
          outcome: string;
          status: Database["public"]["Enums"]["response_status"];
        }[];
      };
      save_timed_progress: {
        Args: {
          p_answers: Json;
          p_has_answer: boolean;
          p_last_question_id: string;
          p_response_id: string;
          p_revision: number;
          p_tab: string;
        };
        Returns: {
          client_revision: number;
          outcome: string;
          question_id: string;
          status: Database["public"]["Enums"]["response_status"];
        }[];
      };
      schedule_background_jobs: {
        Args: { p_app_url: string; p_cron_secret: string };
        Returns: undefined;
      };
      scim_status: {
        Args: { p_workspace_id: string };
        Returns: {
          created_at: string;
          last_used_at: string;
          prefix: string;
        }[];
      };
      shares_workspace_with: { Args: { target_user_id: string }; Returns: boolean };
      signature_audit_add: {
        Args: {
          p_detail: string;
          p_event: string;
          p_ip: unknown;
          p_request: string;
          p_signer: string;
          p_ua: string;
        };
        Returns: number;
      };
      signature_audit_intact: { Args: { p_request: string }; Returns: boolean };
      signature_audit_intact_for_member: {
        Args: { p_request: string };
        Returns: boolean;
      };
      signature_decline: {
        Args: { p_ip: unknown; p_reason: string; p_signer: string; p_ua: string };
        Returns: string;
      };
      signature_open: {
        Args: { p_ip: unknown; p_signer: string; p_ua: string; p_via: string };
        Returns: boolean;
      };
      signature_sign: {
        Args: {
          p_fields: number;
          p_initials: string;
          p_ip: unknown;
          p_kind: string;
          p_png: string;
          p_signer: string;
          p_svg: string;
          p_ua: string;
          p_values: Json;
        };
        Returns: Json;
      };
      signature_start: { Args: { p_request: string }; Returns: string[] };
      signature_void: {
        Args: { p_reason: string; p_request: string; p_who: string };
        Returns: boolean;
      };
      signing_seal_key: { Args: Record<PropertyKey, never>; Returns: string };
      signing_seal_key_store: { Args: { p_p12: string }; Returns: string };
      sitemap_forms: {
        Args: Record<PropertyKey, never>;
        Returns: {
          hostname: string;
          is_default: boolean;
          slug: string;
          updated_at: string;
        }[];
      };
      smtp_password: { Args: { p_workspace_id: string }; Returns: string };
      smtp_prune: { Args: Record<PropertyKey, never>; Returns: number };
      smtp_save_settings: {
        Args: {
          p_password: string;
          p_settings: Json;
          p_user_id: string;
          p_workspace_id: string;
        };
        Returns: undefined;
      };
      smtp_take_slot: {
        Args: { p_limit: number; p_workspace_id: string };
        Returns: boolean;
      };
      smtp_turn_off: {
        Args: { p_user_id: string; p_workspace_id: string };
        Returns: boolean;
      };
      snapshot_email_templates: {
        Args: { p_form_id: string; p_form_version_id: string };
        Returns: number;
      };
      spend_usage: {
        Args: {
          p_amount?: number;
          p_limit: number;
          p_metric: string;
          p_workspace_id: string;
        };
        Returns: number;
      };
      sso_satisfied: { Args: { target_workspace_id: string }; Returns: boolean };
      staff_email_active: { Args: { p_email: string }; Returns: boolean };
      staff_invite_accept: {
        Args: { p_token_hash: string; p_user_id: string };
        Returns: Json;
      };
      staff_invite_lookup: { Args: { p_token_hash: string }; Returns: Json };
      staff_log_auth_event: {
        Args: {
          p_details: Json;
          p_email: string;
          p_event: string;
          p_ip: string;
          p_outcome: string;
          p_user_agent: string;
        };
        Returns: undefined;
      };
      step_bucket: { Args: { p_edges: number[]; p_value: number }; Returns: number };
      step_finish_edges: { Args: Record<PropertyKey, never>; Returns: number[] };
      step_form_totals: {
        Args: { p_form_id: string; p_from: string; p_to: string; p_version_id: string };
        Returns: {
          completions: number;
          device: string;
          finish_buckets: number[];
          starts: number;
          views: number;
        }[];
      };
      step_histogram: {
        Args: { p_buckets: number[]; p_size: number };
        Returns: number[];
      };
      step_question_days: {
        Args: {
          p_devices: string[];
          p_form_id: string;
          p_from: string;
          p_question_id: string;
          p_to: string;
          p_version_id: string;
        };
        Returns: {
          day: string;
          left_here: number;
          saw: number;
        }[];
      };
      step_question_totals: {
        Args: { p_form_id: string; p_from: string; p_to: string; p_version_id: string };
        Returns: {
          answered: number;
          device: string;
          left_here: number;
          question_id: string;
          saw: number;
          skipped: number;
          time_buckets: number[];
        }[];
      };
      step_time_edges: { Args: Record<PropertyKey, never>; Returns: number[] };
      survey_add_recipients: { Args: { p_send_id: string }; Returns: number };
      survey_audience: {
        Args: { p_list_id: string };
        Returns: {
          bounced: number;
          complained: number;
          reach: number;
          suppressed: number;
          total: number;
          unsubscribed: number;
        }[];
      };
      survey_claim: {
        Args: {
          p_delays?: number[];
          p_kind: string;
          p_limit: number;
          p_manual_at?: string;
          p_send_id: string;
        };
        Returns: {
          attempts: number;
          completed_at: string | null;
          contact_id: string;
          id: string;
          inmail_answer: Json | null;
          last_change_at: string;
          last_reminder_at: string | null;
          locked_until: string | null;
          next_attempt_at: string;
          opened_at: string | null;
          provider_message_id: string | null;
          reminders_sent: number;
          response_id: string | null;
          send_id: string;
          sent_at: string | null;
          skip_reason: string | null;
          started_at: string | null;
          status: string;
          token_hash: string | null;
          workspace_id: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "survey_send_recipients";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      survey_invite: {
        Args: { p_token_hash: string };
        Returns: {
          contact_email: string;
          email: Json;
          fields: Json;
          first_name: string;
          form_id: string;
          last_name: string;
          links_close_at: string;
          recipient_id: string;
          response_id: string;
          send_id: string;
          send_status: string;
          sent_at: string;
          status: string;
          workspace_id: string;
        }[];
      };
      survey_prune: { Args: Record<PropertyKey, never>; Returns: number };
      survey_release: {
        Args: {
          p_agency_day: string;
          p_agency_id: string;
          p_day: string;
          p_n: number;
          p_workspace_id: string;
        };
        Returns: undefined;
      };
      survey_reserve: {
        Args: {
          p_agency_cap: number;
          p_agency_day: string;
          p_agency_id: string;
          p_cap: number;
          p_day: string;
          p_n: number;
          p_workspace_id: string;
        };
        Returns: number;
      };
      survey_schedule_claim: {
        Args: { p_limit: number };
        Returns: {
          created_at: string;
          created_by: string | null;
          email: Json;
          ends_on: string | null;
          first_question_in_email: boolean;
          form_id: string;
          id: string;
          link_days: number | null;
          list_id: string | null;
          locked_until: string | null;
          max_waves: number | null;
          missed_note: string | null;
          name: string;
          next_run_at: string | null;
          paused_reason: string | null;
          rule: Json;
          skip_recent_days: number | null;
          starts_on: string;
          status: string;
          time_zone: string;
          trend_kind: string | null;
          trend_question_id: string | null;
          updated_at: string;
          waves_sent: number;
          workspace_id: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "survey_schedules";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      survey_send_stats: {
        Args: { p_send_id: string; p_time_zone: string };
        Returns: Json;
      };
      survey_start_wave: {
        Args: {
          p_due: string;
          p_next_run_at: string;
          p_schedule_id: string;
          p_wave_no: number;
          p_window_end: number;
          p_window_start: number;
        };
        Returns: string;
      };
      survey_wave_refresh: { Args: { p_send_id: string }; Returns: undefined };
      sync_option_limits: {
        Args: { p_form: string; p_limits: Json };
        Returns: undefined;
      };
      take_option_places: {
        Args: { p_hold_until: string; p_items: Json; p_response: string };
        Returns: {
          out_left: number;
          out_option: string;
          out_question: string;
        }[];
      };
      trash_folder: {
        Args: {
          p_actor?: string;
          p_actor_name?: string;
          p_folder_id: string;
          p_workspace_id: string;
        };
        Returns: Json;
      };
      trash_form: {
        Args: {
          p_actor?: string;
          p_actor_name?: string;
          p_form_id: string;
          p_workspace_id: string;
        };
        Returns: Json;
      };
      trash_responses: { Args: { p_ids: string[]; p_item: string }; Returns: number };
      unpublish_form: { Args: { target_form_id: string }; Returns: undefined };
      unschedule_background_jobs: {
        Args: Record<PropertyKey, never>;
        Returns: undefined;
      };
      update_response_answers: {
        Args: {
          p_answers: Json;
          p_calculations: Json;
          p_changed_by: string;
          p_ending: string;
          p_max_edits: number;
          p_member: string;
          p_places: Json;
          p_response: string;
          p_version: number;
        };
        Returns: {
          new_version: number;
          outcome: string;
          short: Json;
        }[];
      };
      valid_embed_config: { Args: { p: Json }; Returns: boolean };
      valid_embed_origins: { Args: { p_origins: string[] }; Returns: boolean };
      valid_embed_rules: { Args: { p: Json }; Returns: boolean };
      valid_geo_rule: { Args: { p: Json }; Returns: boolean };
      valid_geo_texts: { Args: { p: Json }; Returns: boolean };
      webhook_endpoint_wants: {
        Args: { p_config: Json; p_event: string };
        Returns: boolean;
      };
      withdraw_plan_request: { Args: { p_workspace_id: string }; Returns: boolean };
      workspace_manager: {
        Args: { p_workspace_id: string };
        Returns: {
          agency_name: string;
          home_workspace_id: string;
          owner_email: string;
          support_email: string;
        }[];
      };
      workspace_referrals: {
        Args: { p_since: string; p_workspace_id: string };
        Returns: {
          form_id: string;
          people: number;
          title: string;
        }[];
      };
      workspace_role_for: {
        Args: { target_workspace_id: string };
        Returns: Database["public"]["Enums"]["workspace_role"];
      };
      workspace_security_summary: { Args: { p_workspace_id: string }; Returns: Json };
      workspace_session_check: { Args: { p_workspace_id: string }; Returns: string };
      workspace_status: { Args: { p_workspace_id: string }; Returns: string };
      workspace_storage_bytes: { Args: { p_workspace_id: string }; Returns: number };
      workspaces_requiring_sso: { Args: Record<PropertyKey, never>; Returns: number };
    };
    Enums: {
      form_version_status: "draft" | "published" | "archived";
      response_status: "in_progress" | "partial" | "completed";
      sheets_sync_status: "pending" | "succeeded" | "failed" | "exhausted" | "skipped";
      upload_status: "pending" | "clean" | "quarantined" | "deleted";
      webhook_delivery_status:
        "pending" | "succeeded" | "failed" | "exhausted" | "skipped";
      workspace_role: "owner" | "editor" | "admin" | "viewer";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      form_version_status: ["draft", "published", "archived"],
      response_status: ["in_progress", "partial", "completed"],
      sheets_sync_status: ["pending", "succeeded", "failed", "exhausted", "skipped"],
      upload_status: ["pending", "clean", "quarantined", "deleted"],
      webhook_delivery_status: ["pending", "succeeded", "failed", "exhausted", "skipped"],
      workspace_role: ["owner", "editor", "admin", "viewer"],
    },
  },
} as const;
