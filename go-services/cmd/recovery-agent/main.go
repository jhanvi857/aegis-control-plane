package main

import (
	"context"
	"flag"
	"fmt"
	"os"
	"os/signal"
	"syscall"

	agent "github.com/aegis/go-services/recovery-agent"
)

func main() {
	configPath := flag.String("config", "agent.json", "path to the local agent configuration")
	flag.Parse()
	config, err := agent.LoadConfig(*configPath)
	if err != nil {
		fmt.Fprintln(os.Stderr, "load config:", err)
		os.Exit(2)
	}
	client, err := agent.New(config, nil, nil)
	if err != nil {
		fmt.Fprintln(os.Stderr, "configure agent:", err)
		os.Exit(2)
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if err := client.Run(ctx); err != nil && ctx.Err() == nil {
		fmt.Fprintln(os.Stderr, "agent stopped:", err)
		os.Exit(1)
	}
}
