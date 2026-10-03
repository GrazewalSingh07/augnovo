import logging
import time
import json
import litellm

# Anyone who wants to know what CTree spends registers a callable here for
# the duration of a tree operation (see app/services/conversation.py). Called
# with the response's usage object after every successful completion.
usage_listeners = []


def ChatGPT_API(model, prompt, api_key=None, chat_history=None, temperature=0, max_tokens=None):
    """LLM completion via LiteLLM — supports OpenRouter, OpenAI, Anthropic, etc."""
    max_retries = 5
    for i in range(max_retries):
        try:
            if chat_history:
                messages = list(chat_history)
                messages.append({"role": "user", "content": prompt})
            else:
                messages = [{"role": "user", "content": prompt}]

            kwargs = {
                "model": model,
                "messages": messages,
                "temperature": temperature,
            }
            kwargs["max_tokens"] = max_tokens if max_tokens is not None else 4096
            # Tagged so the indexing token tracker never absorbs a chat's
            # conversation-tree calls into some other user's document.
            kwargs["metadata"] = {"scope": "ctree"}

            response = litellm.completion(**kwargs)
            usage = getattr(response, "usage", None)
            if usage is not None:
                for fn in list(usage_listeners):
                    try:
                        fn(usage)
                    except Exception:
                        pass
            return response.choices[0].message.content
        except Exception as e:
            logging.error(f"LLM call error (attempt {i+1}): {e}")
            if i < max_retries - 1:
                time.sleep(2)
            else:
                logging.error('Max retries reached')
                return "Error"


def extract_json(content):
    try:
        start_idx = content.find("```json")
        if start_idx != -1:
            start_idx += 7
            end_idx = content.rfind("```")
            json_content = content[start_idx:end_idx].strip()
        else:
            json_content = content.strip()

        json_content = json_content.replace('None', 'null')
        json_content = json_content.replace('\n', ' ').replace('\r', ' ')
        json_content = ' '.join(json_content.split())
        return json.loads(json_content)
    except json.JSONDecodeError:
        try:
            json_content = json_content.replace(',]', ']').replace(',}', '}')
            return json.loads(json_content)
        except Exception:
            return {}
    except Exception:
        return {}
