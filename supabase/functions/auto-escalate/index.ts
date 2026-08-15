import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-auto-escalate-secret",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const expectedSecret = Deno.env.get("AUTO_ESCALATE_SECRET") ?? "";
  const providedSecret = req.headers.get("x-auto-escalate-secret") ?? "";

  if (!expectedSecret || providedSecret !== expectedSecret) {
    return new Response(
      JSON.stringify({
        success: false,
        error: "Unauthorized",
      }),
      {
        status: 401,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json",
        },
      }
    );
  }

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );

    const now = new Date();
    const nowIso = now.toISOString();

    const fiveMinutesAgo = new Date(
      now.getTime() - 5 * 60 * 1000
    ).toISOString();

    const tenMinutesAgo = new Date(
      now.getTime() - 10 * 60 * 1000
    ).toISOString();

    // Faculty timeout: class_incharge -> HOD
    const { count: facultyCount, error: facultyError } = await supabase
      .from("outpass_requests")
      .update({
        current_approval_level: "hod",
        visible_to_roles: ["hod"],
        faculty_forwarded_at: nowIso,
      })
      .eq("status", "pending")
      .eq("current_approval_level", "class_incharge")
      .lt("created_at", fiveMinutesAgo)
      .select("id", { count: "exact", head: true });

    if (facultyError) {
      throw new Error(
        `Faculty escalation failed: ${facultyError.message}`
      );
    }

    // HOD timeout: HOD -> Principal
    const { count: hodCount, error: hodError } = await supabase
      .from("outpass_requests")
      .update({
        current_approval_level: "principal",
        visible_to_roles: ["principal"],
        hod_forwarded_at: nowIso,
      })
      .eq("status", "pending")
      .eq("current_approval_level", "hod")
      .lt("faculty_forwarded_at", tenMinutesAgo)
      .select("id", { count: "exact", head: true });

    if (hodError) {
      throw new Error(
        `HOD escalation failed: ${hodError.message}`
      );
    }

    return new Response(
      JSON.stringify({
        success: true,
        faculty_to_hod: facultyCount ?? 0,
        hod_to_principal: hodCount ?? 0,
      }),
      {
        status: 200,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json",
        },
      }
    );
  } catch (error) {
    console.error("Auto escalation error:", error);

    return new Response(
      JSON.stringify({
        success: false,
        error: error instanceof Error
          ? error.message
          : "Unknown error",
      }),
      {
        status: 500,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json",
        },
      }
    );
  }
});
