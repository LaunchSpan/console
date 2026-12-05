.PHONY: install run build test

HOST ?= 127.0.0.1
PORT ?= 5173
NPM ?= npm

ifneq ($(wildcard .local/bin/node),)
export PATH := $(abspath .local/bin):$(PATH)
endif

install:
	$(NPM) ci

run:
	$(NPM) run dev -- --host $(HOST) --port $(PORT) --strictPort

build:
	$(NPM) run build

test:
	$(NPM) test
