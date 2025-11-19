import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Calendar, Clock, Download, Plus, User, LogOut, QrCode } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { outpassRequestSchema } from "@/lib/schemas";

interface OutpassRequest {
  id: string;
  purpose: string;
  created_at: string;
  from_date: string;
  to_date: string;
  status: string;
  approved_by?: string | null;
  qr_code?: string | null;
  approved_at?: string | null;
}

interface StudentDashboardProps {
  userData: any;
  onLogout: () => void;
}

export default function StudentDashboard({ userData, onLogout }: StudentDashboardProps) {
  const [outpassRequests, setOutpassRequests] = useState<OutpassRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const { toast } = useToast();
  const [newRequest, setNewRequest] = useState({
    purpose: "",
    fromDate: "",
    toDate: ""
  });
  const [showNewRequestDialog, setShowNewRequestDialog] = useState(false);

  // Helper for month/year filtering
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0"); // 01-12
  const year = now.getFullYear();
  const startOfMonth = `${year}-${month}-01T00:00:00`;
  const endOfMonth = `${year}-${month}-31T23:59:59`;

  const monthlyLimit = 4;

  // Fetch student's outpass requests
  const fetchRequests = async () => {
    try {
      const { data, error } = await supabase
        .from('outpass_requests')
        .select('*')
        .eq('student_id', userData.id)
        .order('created_at', { ascending: false });

      if (error) throw error;
      setOutpassRequests(data || []);
    } catch (error: any) {
      toast({
        title: "Error",
        description: "Unable to load your requests. Please try again.",
        variant: "destructive"
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRequests();

    // Subscribe to realtime changes
    const channel = supabase
      .channel('student-requests')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'outpass_requests',
          filter: `student_id=eq.${userData.id}`
        },
        (payload) => {
          console.log('Realtime update:', payload);
          fetchRequests();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [userData.id]);

  // Calculate number of requests for this month
  const usedThisMonth = outpassRequests.filter(req => {
    const d = new Date(req.created_at);
    return (
      d.getFullYear() === year &&
      d.getMonth() + 1 === Number(month)
    );
  }).length;

  const handleSubmitRequest = async () => {
    // Monthly limit check
    try {
      const { data: outpassRequestsThisMonth, error } = await supabase
        .from('outpass_requests')
        .select('id')
        .eq('student_id', userData.id)
        .gte('created_at', startOfMonth)
        .lte('created_at', endOfMonth);

      if ((outpassRequestsThisMonth?.length ?? 0) >= monthlyLimit) {
        toast({
          title: "Monthly Outpass Limit Exceeded",
          description: "You have already submitted four outpass requests for this month.",
          variant: "destructive",
        });
        return;
      }
    } catch (error) {
      toast({
        title: "Error",
        description: "Could not verify your monthly request count. Please try again.",
        variant: "destructive",
      });
      return;
    }

    // Client-side validation
    const validation = outpassRequestSchema.safeParse({
      purpose: newRequest.purpose,
      from_date: newRequest.fromDate ? new Date(newRequest.fromDate).toISOString() : "",
      to_date: newRequest.toDate ? new Date(newRequest.toDate).toISOString() : "",
    });

    if (!validation.success) {
      const firstIssue = validation.error.issues[0];
      toast({
        title: "Validation Error",
        description: firstIssue?.message || "Please check your inputs",
        variant: "destructive",
      });
      return;
    }

    try {
      const { data, error } = await supabase.functions.invoke('request-outpass', {
        body: validation.data,
      });

      if (error) throw error;

      toast({
        title: "Success",
        description: "Outpass request submitted successfully",
      });

      setNewRequest({
        purpose: "",
        fromDate: "",
        toDate: "",
      });
      setShowNewRequestDialog(false);
      fetchRequests();
    } catch (error: any) {
      toast({
        title: "Error",
        description: "Could not submit request. Please try again.",
        variant: "destructive",
      });
    }
  };

  const getStatusColor = (status: string) => {
    switch (status.toLowerCase()) {
      case "approved": return "bg-success text-success-foreground";
      case "rejected": return "bg-destructive text-destructive-foreground";
      default: return "bg-warning text-warning-foreground";
    }
  };

  const generateQRCode = (requestId: string) => {
    alert(`QR Code for ${requestId}. Implementation needed for actual QR generation.`);
  };

  if (loading) {
    return <div className="min-h-screen flex items-center justify-center">Loading...</div>;
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-primary/5 via-background to-primary-light/10">
      {/* Header */}
      <header className="bg-card/80 backdrop-blur-sm border-b shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center py-4">
            <div className="flex items-center space-x-4">
              <User className="w-8 h-8 text-primary" />
              <div>
                <h1 className="text-xl font-semibold">Student Dashboard</h1>
                <p className="text-muted-foreground text-sm">Welcome, {userData.full_name || "Student"}</p>
              </div>
            </div>
            <Button variant="outline" onClick={onLogout}>
              <LogOut className="w-4 h-4 mr-2" />
              Logout
            </Button>
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Stats Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
        <Card>
  <CardHeader className="pb-2">
    <CardTitle className="text-sm font-medium">Monthly Usage</CardTitle>
  </CardHeader>
  <CardContent>
    <div className="text-2xl font-bold text-primary">{usedThisMonth}/{monthlyLimit}</div>
    <Progress value={(usedThisMonth / monthlyLimit) * 100} className="mt-2" />
    <p className="text-xs text-muted-foreground mt-2">
      {monthlyLimit - usedThisMonth} requests remaining
    </p>
    {usedThisMonth >= monthlyLimit && (
      <div className="mt-2 text-warning text-sm font-semibold">
        You have reached your limit.
      </div>
    )}
  </CardContent>
</Card>


          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">Active Requests</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-warning">
                {outpassRequests.filter(req => req.status === "pending").length}
              </div>
              <p className="text-xs text-muted-foreground mt-2">Awaiting approval</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">Approved</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-success">
                {outpassRequests.filter(req => req.status === "approved").length}
              </div>
              <p className="text-xs text-muted-foreground mt-2">Ready to use</p>
            </CardContent>
          </Card>
        </div>

        {/* Actions */}
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-2xl font-bold">Outpass Requests</h2>
          <Dialog open={showNewRequestDialog} onOpenChange={setShowNewRequestDialog}>
            <DialogTrigger asChild>
              <Button variant="default" size="lg">
                <Plus className="w-4 h-4 mr-2" />
                New Request
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-2xl">
              <DialogHeader>
                <DialogTitle>Apply for Outpass</DialogTitle>
              </DialogHeader>
              
              <div className="grid gap-4 mt-4">
                <div className="space-y-2">
                  <Label htmlFor="purpose">Purpose</Label>
                  <Textarea
                    id="purpose"
                    placeholder="Reason for outpass"
                    value={newRequest.purpose}
                    onChange={(e) => setNewRequest(prev => ({ ...prev, purpose: e.target.value }))}
                  />
                </div>
                
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="fromDate">From Date & Time</Label>
                    <Input
                      id="fromDate"
                      type="datetime-local"
                      value={newRequest.fromDate}
                      onChange={(e) => setNewRequest(prev => ({ ...prev, fromDate: e.target.value }))}
                    />
                  </div>
                  
                  <div className="space-y-2">
                    <Label htmlFor="toDate">To Date & Time</Label>
                    <Input
                      id="toDate"
                      type="datetime-local"
                      value={newRequest.toDate}
                      onChange={(e) => setNewRequest(prev => ({ ...prev, toDate: e.target.value }))}
                    />
                  </div>
                </div>
              </div>
              
              {usedThisMonth >= monthlyLimit && (
                <div className="bg-warning/10 border border-warning rounded-lg p-3 mt-4">
                  <p className="text-warning text-sm">
                    ⚠️ You have reached your monthly limit. This request will be forwarded to HOD for approval.
                  </p>
                </div>
              )}
              
              <Button onClick={handleSubmitRequest} className="w-full mt-6"size="lg" disabled={usedThisMonth >= monthlyLimit} >
  Submit Request
</Button>

            </DialogContent>
          </Dialog>
        </div>

        {/* Requests List */}
        <div className="space-y-4">
          {outpassRequests.length === 0 ? (
            <Card>
              <CardContent className="p-12 text-center">
                <p className="text-muted-foreground">No outpass requests yet. Create your first request!</p>
              </CardContent>
            </Card>
          ) : (
            outpassRequests.map((request) => (
              <Card key={request.id} className="hover:shadow-md transition-shadow">
                <CardContent className="p-6">
                  <div className="flex justify-between items-start mb-4">
                    <div>
                      <h3 className="font-semibold text-lg">#{request.id.slice(0, 8)}</h3>
                      <p className="text-muted-foreground">{request.purpose}</p>
                    </div>
                    <Badge className={getStatusColor(request.status)}>
                      {request.status.toUpperCase()}
                    </Badge>
                  </div>
                  
                  <div className="grid grid-cols-2 md:grid-cols-3 gap-4 text-sm">
                    <div className="flex items-center space-x-2">
                      <Calendar className="w-4 h-4 text-muted-foreground" />
                      <span>Applied: {new Date(request.created_at).toLocaleDateString()}</span>
                    </div>
                    <div className="flex items-center space-x-2">
                      <Clock className="w-4 h-4 text-muted-foreground" />
                      <span>From: {new Date(request.from_date).toLocaleString()}</span>
                    </div>
                    <div className="flex items-center space-x-2">
                      <Clock className="w-4 h-4 text-muted-foreground" />
                      <span>To: {new Date(request.to_date).toLocaleString()}</span>
                    </div>
                  </div>
                  
                  {request.status === "approved" && (
                    <div className="flex space-x-2 mt-4">
                      <Button 
                        variant="outline" 
                        size="sm"
                        onClick={() => generateQRCode(request.id)}
                      >
                        <QrCode className="w-4 h-4 mr-1" />
                        QR Code
                      </Button>
                      <Button variant="outline" size="sm">
                        <Download className="w-4 h-4 mr-1" />
                        PDF
                      </Button>
                    </div>
                  )}

                  {request.approved_at && (
                    <p className="text-xs text-success mt-2">
                      Approved on: {new Date(request.approved_at).toLocaleString()}
                    </p>
                  )}
                </CardContent>
              </Card>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
