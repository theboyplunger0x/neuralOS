#include <jni.h>
#include <llama.h>

#include <algorithm>
#include <memory>
#include <stdexcept>
#include <string>
#include <vector>
#include <atomic>
#include <mutex>
#include <unordered_map>

namespace {
using Model = std::unique_ptr<llama_model, decltype(&llama_model_free)>;
using Context = std::unique_ptr<llama_context, decltype(&llama_free)>;
using Sampler = std::unique_ptr<llama_sampler, decltype(&llama_sampler_free)>;

std::string bytes(JNIEnv *env, jbyteArray input) {
    std::string result(env->GetArrayLength(input), '\0');
    env->GetByteArrayRegion(input, 0, result.size(), reinterpret_cast<jbyte *>(result.data()));
    return result;
}

std::string summarize(llama_model *model, const std::string &text, std::atomic<bool> *cancel = nullptr, int limit = 192) {
    constexpr int context_size = 3072;
    const int output_limit = std::clamp(limit, 1, 512);
    const bool code = cancel != nullptr;
    const auto *vocab = llama_model_get_vocab(model);
    const std::string instruction = code ? "" : "Summarize the following text in English in up to three sentences. "
        "Keep the key facts.\n\n";
    const std::string prefix = code ? "<|im_start|>system\nYou are a coding assistant. Return concise, correct code.\n<|im_end|>\n<|im_start|>user\n" : "<start_of_turn>user\n";
    const std::string suffix = code ? "<|im_end|>\n<|im_start|>assistant\n" : "<end_of_turn>\n<start_of_turn>model\n";
    // Parse turn markers only in the framing, not in user content.
    auto tokenize = [&](const std::string &part, bool bos, bool special) {
        std::vector<llama_token> tokens(part.size() + 8);
        int count = llama_tokenize(vocab, part.data(), part.size(), tokens.data(),
                                   tokens.size(), bos, special);
        if (count < 0) throw std::runtime_error("Could not tokenize the text.");
        tokens.resize(count);
        return tokens;
    };
    auto tokens = tokenize(prefix, true, true);
    auto content = tokenize(instruction + text, false, false);
    auto ending = tokenize(suffix, false, true);
    tokens.insert(tokens.end(), content.begin(), content.end());
    tokens.insert(tokens.end(), ending.begin(), ending.end());
    if (tokens.size() + output_limit > context_size) {
        throw std::runtime_error("The text exceeds the context limit for this test.");
    }

    auto params = llama_context_default_params();
    params.n_ctx = context_size;
    params.n_batch = 128;
    params.n_threads = code ? 2 : 4;
    params.n_threads_batch = code ? 2 : 4;
    if (cancel) {params.abort_callback = [](void *p) {return static_cast<std::atomic<bool> *>(p)->load();};params.abort_callback_data = cancel;}
    Context context(llama_init_from_model(model, params), llama_free);
    if (!context) throw std::runtime_error("Could not start Gemma.");
    Sampler sampler(llama_sampler_init_greedy(), llama_sampler_free);
    if (!sampler) throw std::runtime_error("Could not start the generator.");

    for (size_t offset = 0; offset < tokens.size(); offset += params.n_batch) {
        if (cancel && cancel->load()) throw std::runtime_error("Task stopped.");
        int count = std::min<size_t>(params.n_batch, tokens.size() - offset);
        if (llama_decode(context.get(), llama_batch_get_one(tokens.data() + offset, count))) {
            throw std::runtime_error("Could not process the text.");
        }
    }

    std::string result;
    for (int i = 0; i < output_limit; ++i) {
        if (cancel && cancel->load()) throw std::runtime_error("Task stopped.");
        llama_token token = llama_sampler_sample(sampler.get(), context.get(), -1);
        if (llama_vocab_is_eog(vocab, token)) break;
        char piece[256];
        int length = llama_token_to_piece(vocab, token, piece, sizeof(piece), 0, false);
        if (length < 0) {
            std::vector<char> longer(-length);
            length = llama_token_to_piece(vocab, token, longer.data(), longer.size(), 0, false);
            if (length < 0) throw std::runtime_error("Could not generate the summary.");
            result.append(longer.data(), length);
        } else {
            result.append(piece, length);
        }
        if (i + 1 < output_limit && llama_decode(context.get(), llama_batch_get_one(&token, 1))) {
            throw std::runtime_error("Could not generate the summary.");
        }
    }
    return result;
}
}

extern "C" JNIEXPORT jlong JNICALL
Java_local_pocket_MainActivity_loadModel(JNIEnv *env, jclass, jbyteArray path) {
    static const bool initialized = [] { llama_backend_init(); return true; }();
    return reinterpret_cast<jlong>(
        llama_model_load_from_file(bytes(env, path).c_str(), llama_model_default_params()));
}

extern "C" JNIEXPORT void JNICALL
Java_local_pocket_MainActivity_freeModel(JNIEnv *, jclass, jlong handle) {
    llama_model_free(reinterpret_cast<llama_model *>(handle));
}

extern "C" JNIEXPORT jbyteArray JNICALL
Java_local_pocket_MainActivity_summarize(JNIEnv *env, jclass, jlong handle, jbyteArray input) {
    try {
        const std::string result = summarize(reinterpret_cast<llama_model *>(handle), bytes(env, input));
        auto output = env->NewByteArray(result.size());
        if (output) env->SetByteArrayRegion(output, 0, result.size(),
            reinterpret_cast<const jbyte *>(result.data()));
        return output;
    } catch (const std::exception &error) {
        env->ThrowNew(env->FindClass("java/lang/IllegalStateException"), error.what());
        return nullptr;
    }
}

namespace {
struct CodeModel { Model model{nullptr,llama_model_free}; std::atomic<bool> canceled{false}; };
std::mutex code_mutex;
std::unordered_map<jlong,std::shared_ptr<CodeModel>> code_models;
jlong next_handle=1;
std::shared_ptr<CodeModel> code_model(jlong handle) {std::lock_guard<std::mutex> lock(code_mutex);auto it=code_models.find(handle);if(it==code_models.end())throw std::runtime_error("Code model is closed.");return it->second;}
}
extern "C" JNIEXPORT jlong JNICALL Java_org_neuralos_vision_CodeEngine_loadModel(JNIEnv *env,jclass,jbyteArray path) {
 static const bool initialized=[] {llama_backend_init();return true;}();
 auto item=std::make_shared<CodeModel>();auto params=llama_model_default_params();params.n_gpu_layers=0;
 item->model.reset(llama_model_load_from_file(bytes(env,path).c_str(),params));if(!item->model)return 0;
 std::lock_guard<std::mutex> lock(code_mutex);jlong handle=next_handle++;code_models.emplace(handle,item);return handle;
}
extern "C" JNIEXPORT void JNICALL Java_org_neuralos_vision_CodeEngine_cancelModel(JNIEnv *,jclass,jlong handle) {std::lock_guard<std::mutex> lock(code_mutex);auto it=code_models.find(handle);if(it!=code_models.end())it->second->canceled=true;}
extern "C" JNIEXPORT void JNICALL Java_org_neuralos_vision_CodeEngine_freeModel(JNIEnv *,jclass,jlong handle) {std::lock_guard<std::mutex> lock(code_mutex);code_models.erase(handle);}
extern "C" JNIEXPORT jbyteArray JNICALL Java_org_neuralos_vision_CodeEngine_generateCode(JNIEnv *env,jclass,jlong handle,jbyteArray input,jint limit) {
 try {auto model=code_model(handle);const auto prompt=bytes(env,input);if(prompt.empty()||prompt.size()>32000)throw std::runtime_error("Invalid prompt.");auto result=summarize(model->model.get(),prompt,&model->canceled,limit);auto out=env->NewByteArray(result.size());if(out)env->SetByteArrayRegion(out,0,result.size(),reinterpret_cast<const jbyte *>(result.data()));return out;}
 catch(const std::exception &e){env->ThrowNew(env->FindClass("java/lang/IllegalStateException"),e.what());return nullptr;}
}
