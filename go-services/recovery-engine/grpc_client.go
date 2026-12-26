package main

import (
	"context"
	"log"
	"sync"
	"time"

	"github.com/aegis/go-services/internal/grpcsecurity"
	recoverypb "github.com/aegis/go-services/shared/pb/recovery"
	"google.golang.org/grpc"
)

type PythonGRPCClient struct {
	serverAddr string
	conn       *grpc.ClientConn
	recoveryCl recoverypb.RecoveryServiceClient
	mu         sync.RWMutex
}

func NewPythonGRPCClient(addr string) *PythonGRPCClient {
	if addr == "" {
		addr = "localhost:50051"
	}
	return &PythonGRPCClient{
		serverAddr: addr,
	}
}

func (c *PythonGRPCClient) Connect(ctx context.Context) error {
	c.mu.Lock()
	defer c.mu.Unlock()

	log.Printf("[grpc-client] Connecting to Python Decision Engine at %s...", c.serverAddr)
	creds, err := grpcsecurity.ClientCredentials()
	if err != nil {
		return err
	}
	conn, err := grpc.DialContext(ctx, c.serverAddr,
		grpc.WithTransportCredentials(creds),
	)
	if err != nil {
		return err
	}
	c.conn = conn
	c.recoveryCl = recoverypb.NewRecoveryServiceClient(conn)
	return nil
}

func (c *PythonGRPCClient) ExecutePlan(ctx context.Context, plan *recoverypb.RecoveryPlan) (*recoverypb.RecoveryResult, error) {
	c.mu.RLock()
	if c.conn == nil {
		c.mu.RUnlock()
		if err := c.Connect(ctx); err != nil {
			return nil, err
		}
	} else {
		c.mu.RUnlock()
	}
	callCtx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	return c.recoveryCl.ExecutePlan(callCtx, plan)
}
